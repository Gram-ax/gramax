import type { Article } from "@core/FileStructue/Article/Article";
import articleBody from "@core/FileStructue/articleBody";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { UpdateItemProps } from "@core/FileStructue/Item/Item";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type { ArticleEditParse } from "@ext/git/core/GitConflict/logic/articleEditParse";
import { disputesOutsideText } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import { CATALOG_PROPERTIES_KEY, catalogPropertyId } from "@ext/git/core/GitConflict/logic/mergeProperties";
import type { ConflictSide } from "@ext/git/core/GitConflict/model/ArticleConflict";
import { countUnresolvedGitConflicts } from "@ext/markdown/elements/gitConflict/edit/logic/containsGitConflict";

type CatalogPropertyValue = { id: string; value?: unknown };

const withChosen = (current: Record<string, unknown>, key: string, chosen: unknown) => {
	const props = { ...current };
	const id = catalogPropertyId(key);
	if (id === null) {
		if (chosen === undefined) delete props[key];
		else props[key] = chosen;
		return props;
	}

	const entries = (props[CATALOG_PROPERTIES_KEY] as CatalogPropertyValue[] | undefined) ?? [];
	const at = entries.findIndex((entry) => String(entry.id) === id);
	const list = entries.filter((_, index) => index !== at);
	// In its own place: moved to the end, it would show in the frontmatter as a change nobody made.
	if (chosen !== undefined) list.splice(at < 0 ? list.length : at, 0, { id, value: chosen });
	if (list.length) props[CATALOG_PROPERTIES_KEY] = list;
	else delete props[CATALOG_PROPERTIES_KEY];
	return props;
};

const settleProperty = async (
	parse: ArticleEditParse,
	catalog: ContextualCatalog,
	manifest: ConflictManifestProvider,
	article: Article,
	key: string,
	side: ConflictSide,
) => {
	const path = catalog.getRepositoryRelativePath(article.ref).value;
	const record = (await manifest.read()).files[path];
	const dispute = record?.properties.find((entry) => entry.key === key);
	if (!record || !dispute) return;

	const properties = record.properties.map((entry) => (entry.key === key ? { ...entry, decided: side } : entry));
	// Counted from the document rather than lowered by one: a body conflict resolved outside the
	// editor lowers nothing, and the difference would strand a record with nothing to act on.
	const inBody = countUnresolvedGitConflicts(await parse(article, articleBody(await article.getContent())));
	const unresolvedCount = inBody + disputesOutsideText({ ...record, properties });

	// Before the save, whose file event the staging guard answers by reading the manifest.
	await manifest.apply({ counts: [{ path, unresolvedCount }], properties: [{ path, properties }] });

	const chosen = side === "mine" ? dispute.mine : dispute.incoming;
	article.setMergedProps(withChosen(article.props as Record<string, unknown>, key, chosen) as UpdateItemProps);
	await article.save();
};

export default settleProperty;
