import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import type { Item } from "@core/FileStructue/Item/Item";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

const templateOf = (catalog: ReadonlyCatalog, id: string) => catalog.customProviders.templateProvider.getArticle(id);

/** A template of the item's own catalog stays in that catalog, so the item cannot follow it elsewhere. */
export const usesCatalogTemplate = async (catalog: ReadonlyCatalog, item: Item): Promise<boolean> => {
	const id = item.props.template;
	return !!id && !!(await templateOf(catalog, id));
};

const withDescendants = (item: Item): Item[] =>
	item.type === ItemType.category ? [item, ...(item as Category).items.flatMap(withDescendants)] : [item];

const catalogTemplateError = (moved: Item, item: Item) =>
	new DefaultError(
		moved === item
			? t("article.move.cannot-move-template")
			: t("article.move.cannot-move-template-inside").replace("{{title}}", () => moved.getTitle()),
	);

/**
 * A template reference is a bare id resolved in the article's catalog first, so a moved article may use only
 * templates from outside the source catalog, and only while the target catalog has no template of that id.
 */
export const assertTemplatesMovable = async (
	source: ReadonlyCatalog,
	item: Item,
	target?: ReadonlyCatalog,
): Promise<void> => {
	for (const moved of withDescendants(item)) {
		const id = moved.props.template;
		if (!id) continue;
		if (await templateOf(source, id)) throw catalogTemplateError(moved, item);

		const shadowing = target && (await templateOf(target, id));
		if (!shadowing) continue;
		// A missing template (a dangling id, or shared materials that did not load) has nothing to be replaced.
		const shared = await ArticleProvider.resolve(source, "template", id);
		const message = shared ? t("article.move.template-taken") : t("article.move.template-taken-unresolved");
		throw new DefaultError(
			message
				.replace("{{catalog}}", () => target.props.title ?? target.name)
				.replace("{{template}}", () => shadowing.getTitle() ?? id)
				.replace("{{shared}}", () => shared?.article.getTitle() ?? id),
		);
	}
};
