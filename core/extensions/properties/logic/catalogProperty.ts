import type Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { assertItemChangeable } from "@core/FileStructue/Catalog/CatalogBehavior";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type ResourceUpdaterFactory from "@core/Resource/ResourceUpdaterFactory";
import sortMapByName from "@ext/markdown/elements/view/render/logic/sortMap";
import { deleteProperty, updateProperty } from "@ext/properties/logic/changeProperty";
import { FLAG_SET } from "@ext/properties/logic/grouping/groupArticles";
import {
	isHasValue,
	isManyProperty,
	type Property,
	type PropertyUsage,
	type PropertyValue,
	SystemProperties,
} from "@ext/properties/models";

class CatalogProperty {
	private _catalogMap: Map<string, Property>;

	constructor(
		private _catalog: ContextualCatalog,
		private _resourceUpdaterFactory?: ResourceUpdaterFactory,
	) {
		this._catalogMap = new Map(
			this._catalog.props.properties
				.map((prop) => ({ ...prop, id: prop.id ?? prop.name }))
				.filter((prop) => !SystemProperties[prop.id])
				.map((prop) => [prop.id, prop]),
		);
	}

	public async getUsages(articlePath: Path, propertyName: string, values: string[]): Promise<PropertyUsage[]> {
		const articles = this._catalog.deref.getItems().filter((article: Article) => {
			if (!article.props?.properties) return false;
			const index = article.props?.properties.findIndex((property) => this._propId(property) === propertyName);

			if (index === -1) return false;
			const newProps = { ...article.props, logicPath: article.logicPath };

			if (values) return values.some((val) => newProps.properties[index].value.includes(val));
			return true;
		});

		if (!articles.length) return;
		const curArticle = this._catalog.findItemByItemPath(articlePath);

		return await Promise.all(
			articles.map(async (article: Article) => {
				const resourcePath = curArticle.ref.path.getRelativePath(article.ref.path).value;
				return {
					title: article.getTitle(),
					resourcePath,
					linkPath: await this._catalog.getPathname(article),
				};
			}),
		);
	}

	public async update(articlePath: Path, propertyName: string, newValue: string, isDelete?: boolean) {
		const article = this._catalog.findItemByItemPath(articlePath);
		if (!article) return;

		const properties = isDelete
			? deleteProperty(propertyName, article.props.properties)
			: updateProperty(propertyName, newValue, this._catalogMap, article.props.properties);

		// updateProperty yields nothing for a property the catalog lost; writing that drops every property.
		if (!properties) return;

		await this._catalog.updateItemProps(article, { ...article.props, properties }, this._resourceUpdaterFactory);
	}

	public async setValues(articlePath: Path, propertyName: string, values: string[]) {
		const article = this._catalog.findItemByItemPath(articlePath);
		if (!article) return;

		const property = this._catalogMap.get(propertyName);
		if (!property) return;

		const others = (article.props.properties ?? [])
			.filter((prop) => this._propId(prop) !== propertyName)
			.map((prop) => ({ ...prop, id: this._propId(prop) }));
		const set = this._asPropertyValue(property, values);
		const properties = sortMapByName(
			Array.from(this._catalogMap.keys()),
			(set ? [...others, set] : others) as Property[],
		);

		await this._catalog.updateItemProps(article, { ...article.props, properties }, this._resourceUpdaterFactory);
	}

	private _asPropertyValue(property: Property, values: string[]): PropertyValue | null {
		if (!isHasValue[property.type]) return values.includes(FLAG_SET) ? { id: property.id } : null;
		return values.length ? { id: property.id, value: [...values] } : null;
	}

	public async moveValue(articlePath: Path, propertyName: string, from: string | null, to: string | null) {
		const property = this._catalogMap.get(propertyName);
		if (!property) return;

		const article = this._catalog.findItemByItemPath(articlePath);
		if (!article) return;

		const current = article.props.properties?.find((prop) => this._propId(prop) === propertyName)?.value ?? [];
		const kept = isManyProperty[property.type] ? current.filter((value) => value !== from) : [];
		const next = to && !kept.includes(to) ? [...kept, to] : kept;

		await this.setValues(articlePath, propertyName, next);
	}

	public async remove(articlePath: Path, propertyName: string, value?: string[]): Promise<PropertyValue[]> {
		await this.removeFromArticles(propertyName, value);
		return this._catalog.findItemByItemPath(articlePath)?.props.properties ?? [];
	}

	public async removeFromArticles(propertyName: string, value?: string[]): Promise<Article[]> {
		const changed = this._catalog.deref.getItems().flatMap((article: Article) => {
			const properties = article.props?.properties;
			const index = properties?.findIndex((property) => this._propId(property) === propertyName) ?? -1;
			if (index === -1) return [];
			if (value && !value.some((val) => properties[index].value.includes(val))) return [];
			return [{ article, properties: properties.filter((_, i) => i !== index) }];
		});

		for (const { article } of changed) assertItemChangeable(this._catalog, article);
		await Promise.all(
			changed.map(({ article, properties }) =>
				this._catalog.updateItemProps(article, { ...article.props, properties }, this._resourceUpdaterFactory),
			),
		);

		return changed.map(({ article }) => article);
	}

	private _propId(prop: PropertyValue): string {
		return prop.id ?? (prop as unknown as { name: string }).name;
	}
}

export default CatalogProperty;
