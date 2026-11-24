import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import type { ItemFilter } from "@core/FileStructue/Catalog/Catalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import type { Item } from "@core/FileStructue/Item/Item";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import sortMapByName from "@ext/markdown/elements/view/render/logic/sortMap";
import getCatalogPropertyMap from "@ext/properties/logic/grouping/getCatalogPropertyMap";
import groupArticles, { type ArticleGroup } from "@ext/properties/logic/grouping/groupArticles";
import ViewSorter from "@ext/properties/logic/ViewSorter";
import {
	type Property,
	PropertyTypes,
	type PropertyValue,
	SystemProperties,
	type ViewRenderGroup,
} from "@ext/properties/models";
import { Display } from "../models/display";

export interface ProcessedArticle {
	title: string;
	resourcePath: string;
	linkPath: string;
	itemPath: string;
	otherProps: Property[];
	groupValues: (string | string[])[];
}

export type OrderValue = { id: string; value: string[] };
type ArticleFilterOptions = {
	ignoreProps?: string[];
};

class ViewFilter extends ViewSorter {
	private _catalogPropMap: Map<string, Property>;

	constructor(
		private _defs: PropertyValue[],
		private _orderby: OrderValue[],
		private _groupby: string[],
		private _select: string[],
		private _articles: Article[],
		private _curArticle: Article,
		private _catalog: ReadonlyCatalog,
		private _display: Display = Display.List,
		private _itemFilters: ItemFilter[] = [],
		private _parserContextFactory: ParserContextFactory,
		private _parser: MarkdownParser,
		private _ctx: Context,
	) {
		super();
	}

	public async getFilteredArticles(): Promise<ViewRenderGroup[]> {
		return this._toRenderGroups(this._group(await this._filter()));
	}

	private async _filter(): Promise<ProcessedArticle[]> {
		this._catalogPropMap = getCatalogPropertyMap(this._catalog);
		this._orderby = this._normalizeOrderby(this._orderby);

		const processedArticles = [];
		const uniqueArticles = new Set<string>();
		const systemProperties = (await this._handleSystemProperty(uniqueArticles)) || [];
		processedArticles.push(...systemProperties);
		processedArticles.push(
			...(await Promise.all(
				this._articles
					.filter((article) => this._filterArticle(uniqueArticles, article))
					.map(async (article) => {
						return await this._proccessArticle(article, (refPath) => uniqueArticles.add(refPath));
					}),
			)),
		);

		return processedArticles;
	}

	private _normalizePropertyId(prop: PropertyValue): string {
		return prop.id ?? (prop as unknown as { name: string }).name;
	}

	private _filterArticle(uniqueArticles: Set<string>, article: Item, options?: ArticleFilterOptions) {
		if (uniqueArticles.has(article?.ref?.path?.value)) return false;

		return this._defs.every((defProp) => {
			const articleProp = article.props?.properties?.find((p) => this._normalizePropertyId(p) === defProp.id);
			if (articleProp && defProp?.value?.some((val) => articleProp.value?.includes(val))) return false;

			const ignoreProps = options?.ignoreProps || [];
			const isIgnoreProp = ignoreProps.includes(defProp.id);

			if (defProp?.value?.includes("yes") && !isIgnoreProp) return !articleProp;
			if (defProp?.value?.includes("none") && !isIgnoreProp) return !!articleProp;

			return true;
		});
	}

	private _filterProps(props: Property[]): Property[] {
		return props
			.filter((prop) => this._catalogPropMap.has(prop.id) && this._select.includes(prop.id))
			.map((prop) => {
				if (!prop.value) return prop;
				return { ...prop, value: Array.isArray(prop.value) ? [...prop.value] : [prop.value] };
			});
	}

	private async _proccessArticle(article: Article, callback: (refPath: string) => void): Promise<ProcessedArticle> {
		const resourcePath = this._curArticle.ref.path.getRelativePath(article.ref.path).value;
		const extendedProperties =
			(article.props?.properties?.map((prop) => {
				const id = this._normalizePropertyId(prop);
				const catalogProp = this._catalogPropMap.get(id);
				return catalogProp ? { ...catalogProp, ...prop, id } : { ...prop, id };
			}) as Property[]) ?? [];

		callback(article.ref.path.value);

		return {
			title: article.getTitle(),
			resourcePath,
			itemPath: article.ref.path.value,
			linkPath: await this._catalog.getPathname(article),
			groupValues: this._groupby.map((groupProp) => {
				const prop = extendedProperties.find((p) => p.id === groupProp);
				return prop?.value ?? prop?.id ?? null;
			}),
			otherProps: sortMapByName(
				Array.from(this._catalogPropMap.keys()),
				await this._processProps(article, this._filterProps(extendedProperties)),
			),
		};
	}

	private async _processProps(article: Article, props: Property[]): Promise<Property[]> {
		const newProps = [];

		for (const prop of props) {
			if (prop.type === PropertyTypes.blockMd) {
				const context = await this._parserContextFactory.fromArticle(
					article,
					this._catalog,
					convertContentToUiLanguage(this._ctx.contentLanguage || this._catalog.props.language),
				);

				const content = await this._parser.parse(prop.value?.[0], context);
				newProps.push({ ...prop, value: [content.renderTree] });
				continue;
			}

			newProps.push(prop);
		}

		return newProps;
	}

	private _group(articles: ProcessedArticle[]): ArticleGroup<ProcessedArticle>[] {
		const groupby = this._groupby ?? [];
		return groupArticles(
			this._sortArticle(articles, this._orderby).map((article) => ({
				...article,
				properties: this._toPropertyValues(article, groupby),
			})),
			groupby,
			this._catalogPropMap,
			{
				keepEmptyGroups: this._display === Display.Kanban,
				excludedValues: this._defs.find((prop) => prop.id === groupby[0])?.value ?? [],
				valueOrder: Object.fromEntries(this._orderby.map((order) => [order.id, order.value ?? []])),
			},
		);
	}

	private _toPropertyValues(article: ProcessedArticle, groupby: string[]): PropertyValue[] {
		return groupby.flatMap((id, index) => {
			const value = article.groupValues[index];
			if (value === null || value === undefined) return [];
			return [{ id, value: Array.isArray(value) ? value : [value] }];
		});
	}

	private _toRenderGroups(groups: ArticleGroup<ProcessedArticle>[]): ViewRenderGroup[] {
		return groups.map((group) => {
			if (!group.subgroups?.length)
				return {
					group: group.group.length ? group.group : null,
					groupBy: group.groupBy,
					articles: this._sortArticle(group.articles, this._orderby).map(
						({ title, resourcePath, linkPath, itemPath, otherProps }) => ({
							title,
							resourcePath,
							itemPath,
							linkPath,
							otherProps,
						}),
					),
				};

			return {
				group: group.group,
				groupBy: group.groupBy,
				articles: [],
				subgroups: this._toRenderGroups(group.subgroups),
			};
		});
	}

	private async _handleSystemProperty(uniqueArticles: Set<string>): Promise<ProcessedArticle[]> {
		const defs = this._defs || [];
		const hierarchyDef = defs.find((property) => SystemProperties[property.id]);
		if (!hierarchyDef) return [];

		if (!hierarchyDef.value.includes("child-to-current")) {
			const result: ProcessedArticle[] = [];
			for (const article of (this._curArticle as Category)?.getFilteredItems?.(
				this._itemFilters,
				this._catalog,
			) || []) {
				if (!this._filterArticle(uniqueArticles, article, { ignoreProps: [SystemProperties.hierarchy] }))
					continue;
				result.push(await this._proccessArticle(article as Article, (refPath) => uniqueArticles.add(refPath)));
			}
			return result;
		}
		(this._curArticle as Category)?.items?.map((article) => {
			uniqueArticles.add(article.ref.path.value);
		});

		return [];
	}

	private _normalizeOrderby(orderby: OrderValue[]): OrderValue[] {
		return (orderby || []).map((order) => {
			if (order?.value?.length) return order;

			const values = this._catalogPropMap.get(order.id)?.values;
			return values?.length ? { ...order, value: values } : order;
		});
	}
}

export default ViewFilter;
