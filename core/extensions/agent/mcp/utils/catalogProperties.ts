import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import generateUniqueID from "@core/utils/generateUniqueID";
import CatalogProperty from "@ext/properties/logic/catalogProperty";
import {
	ARTICLE_PROPERTY_TYPES,
	type Property,
	PropertyTypes,
	type PropertyValue,
	SystemProperties,
} from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import assert from "assert";
import matter from "gray-matter";
import * as yaml from "js-yaml";
import { agentConfig } from "../../core/agentConfig";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { CatalogItemLookup } from "./catalogPaths";

type PropertiesDocument = Pick<CatalogProps, "properties" | "filterProperty">;

export type PropertyUsage = {
	id: string;
	values?: string[];
	itemsTotal: number;
	items: ReturnType<CatalogItemLookup["asAgentJSON"]>[];
};

type PropertyRemoval = {
	id: string;
	values?: string[];
};

const AGENT_FIELDS = ["id", "name", "type", "values", "style", "icon", "options"] as const;
const TYPES_WITH_VALUES = new Set<string>([PropertyTypes.enum, PropertyTypes.many]);

export class CatalogPropertiesDocument {
	private constructor() {}

	static is(itemPath: string): boolean {
		return CatalogItemLookup.normalizePath(itemPath) === agentConfig.propertiesItemPath;
	}

	static lookup(catalogName: string): CatalogItemLookup {
		return new CatalogItemLookup(
			catalogName,
			agentConfig.propertiesItemPath,
			MCP_PROMPT_MAP.catalogProperties.title,
		);
	}

	static toAgentMarkdown(props: CatalogProps): string {
		const properties = CatalogPropertiesDocument._agentProperties(props).map(CatalogPropertiesDocument._pickFields);
		const document: PropertiesDocument = { properties };
		if (props.filterProperty) document.filterProperty = props.filterProperty;
		return `---\n${yaml.dump(document, { quotingType: '"' })}---\n`;
	}

	static parse(markdown: string): PropertiesDocument {
		let parsed: matter.GrayMatterFile<string>;
		try {
			parsed = matter(markdown, {});
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			assert(false, `Invalid frontmatter: ${msg}`);
		}
		assert(!parsed.content.trim(), MCP_PROMPT_MAP.catalogProperties.noBody);

		const { properties = [], filterProperty } = parsed.data as PropertiesDocument;
		assert(Array.isArray(properties), "properties must be a list");
		const checked = properties.map(CatalogPropertiesDocument._checkProperty);

		const ids = checked.map((property) => property.id);
		const duplicate = ids.find((id, index) => ids.indexOf(id) !== index);
		assert(!duplicate, `Duplicate property id: ${duplicate}`);
		assert(
			!filterProperty || ids.includes(filterProperty),
			`filterProperty ${filterProperty} is not one of the properties`,
		);

		return { properties: checked, filterProperty: filterProperty || null };
	}

	private static _findRemovals(previous: Property[], next: Property[]): PropertyRemoval[] {
		const nextById = new Map(next.map((property) => [property.id, property]));
		return previous.flatMap((property) => {
			const kept = nextById.get(property.id);
			if (!kept) return [{ id: property.id }];
			const values = (property.values ?? []).filter((value) => !(kept.values ?? []).includes(value));
			return values.length ? [{ id: property.id, values }] : [];
		});
	}

	static async write(
		app: Application,
		ctx: Context,
		catalog: ContextualCatalog,
		markdown: string,
	): Promise<{ removedFrom?: PropertyUsage[] }> {
		const document = CatalogPropertiesDocument.parse(markdown);
		const previous = CatalogPropertiesDocument._agentProperties(catalog.props);
		const templateOnly = CatalogPropertiesDocument._userProperties(catalog.props).filter(
			(property) => !ARTICLE_PROPERTY_TYPES.includes(property.type),
		);
		const taken = document.properties.find((property) => templateOnly.some(({ id }) => id === property.id));
		assert(!taken, `Property id ${taken?.id} is taken by a template property`);
		const removals = CatalogPropertiesDocument._findRemovals(previous, document.properties);

		const removedFrom = await CatalogPropertiesDocument._removeFromArticles(app, ctx, catalog, removals);
		await catalog.updateProps(
			{ ...document, properties: [...document.properties, ...templateOnly] },
			app.resourceUpdaterFactory,
		);

		return removedFrom.length ? { removedFrom } : {};
	}

	private static _userProperties(props: CatalogProps): Property[] {
		return (props.properties ?? [])
			.map((property) => ({ ...property, id: CatalogPropertiesDocument._id(property) }))
			.filter((property) => !SystemProperties[property.id]);
	}

	private static _agentProperties(props: CatalogProps): Property[] {
		return CatalogPropertiesDocument._userProperties(props).filter((property) =>
			ARTICLE_PROPERTY_TYPES.includes(property.type),
		);
	}

	private static _id(property: PropertyValue): string {
		return property.id ?? (property as unknown as { name: string }).name;
	}

	private static _pickFields(property: Property): Property {
		const picked = Object.fromEntries(
			AGENT_FIELDS.filter((field) => property[field] !== undefined).map((field) => [field, property[field]]),
		);
		return picked as unknown as Property;
	}

	private static _checkProperty(raw: unknown): Property {
		assert(raw && typeof raw === "object" && !Array.isArray(raw), "Each property must be a mapping");
		const property = CatalogPropertiesDocument._pickFields(raw as Property);
		property.id ??= generateUniqueID(5);
		const { id, name, type, values, style } = property;
		assert(typeof id === "string" && id.trim(), "Each property needs a non-empty string id");
		assert(typeof name === "string" && name.trim(), `Property ${id}: name must be a non-empty string`);
		assert(
			!SystemProperties[id.toLowerCase()] && !SystemProperties[name.toLowerCase()],
			`Property ${id}: ${SystemProperties.hierarchy} is a system property`,
		);
		assert(
			ARTICLE_PROPERTY_TYPES.includes(type),
			`Property ${id}: type must be one of ${ARTICLE_PROPERTY_TYPES.join(", ")}`,
		);
		if (TYPES_WITH_VALUES.has(type)) {
			assert(
				Array.isArray(values) && values.length && values.every((value) => typeof value === "string" && value),
				`Property ${id}: ${type} needs values — a list of non-empty strings`,
			);
			assert(new Set(values).size === values.length, `Property ${id}: values must be unique`);
		} else {
			assert(values === undefined, `Property ${id}: only Enum and Many have values`);
		}
		assert(
			style === undefined || Object.values(PropertyColor).includes(style),
			`Property ${id}: style must be one of ${Object.values(PropertyColor).join(", ")}`,
		);
		return property;
	}

	private static async _removeFromArticles(
		app: Application,
		ctx: Context,
		catalog: ContextualCatalog,
		removals: PropertyRemoval[],
	): Promise<PropertyUsage[]> {
		if (!removals.length) return [];
		const catalogProperty = new CatalogProperty(catalog, app.resourceUpdaterFactory);
		const usages: PropertyUsage[] = [];
		for (const removal of removals) {
			const articles = await catalogProperty.removeFromArticles(removal.id, removal.values);
			usages.push(CatalogPropertiesDocument._readableUsage(ctx, catalog, removal, articles));
		}
		return usages.filter((usage) => usage.itemsTotal);
	}

	private static _readableUsage(
		ctx: Context,
		catalog: ContextualCatalog,
		removal: PropertyRemoval,
		articles: Article[],
	): PropertyUsage {
		const readable = articles.filter((article) => CatalogItemLookup.canRead(ctx, catalog, article));
		return {
			...removal,
			itemsTotal: readable.length,
			items: readable
				.slice(0, agentConfig.propertyUsagesListMax)
				.map((article) => CatalogItemLookup.fromCatalogItem(catalog, article).asAgentJSON()),
		};
	}
}
