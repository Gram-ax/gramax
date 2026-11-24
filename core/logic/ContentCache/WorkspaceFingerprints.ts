import {
	articleDependency,
	catalogSettingsDependency,
	type Dependency,
	fileDependency,
	fragmentDependency,
	fragmentKeyParts,
	propDependency,
	propKeyParts,
} from "@core/ContentCache/Dependency";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { resolveProp } from "@core/FileStructue/Item/ItemPropsUtils";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import type { Workspace } from "@ext/workspace/Workspace";

/** What the workspace holds now: `null` where there is nothing, `undefined` where it can't tell. */
export interface WorkspaceSnapshot {
	article(path: Path): Promise<Article | null | undefined>;
	catalog(name: string): Promise<ReadonlyCatalog | undefined>;
	file(path: Path): Promise<Buffer | null | undefined>;
}

export type Fingerprints = (dependency: Dependency) => Promise<string | null | undefined>;

/** The fingerprint a dependency would get from a parse now, taken without parsing; `undefined` when it can't be. */
export const workspaceFingerprints =
	(workspace: WorkspaceSnapshot): Fingerprints =>
	async ({ kind, key }) => {
		switch (kind) {
			case "article": {
				const article = await workspace.article(new Path(key));
				if (article === undefined) return undefined;
				return article === null ? null : articleDependency(article, await article.getContent()).fingerprint;
			}
			case "fragment": {
				const { catalogName, scope, id } = fragmentKeyParts(key);
				const catalog = await workspace.catalog(catalogName);
				if (!catalog) return undefined;
				const { resolved, unavailable } = await ArticleProvider.lookup(catalog, "fragment", id, scope);
				return unavailable.length ? undefined : fragmentDependency(catalog, scope, id, resolved).fingerprint;
			}
			case "file": {
				const data = await workspace.file(new Path(key));
				return data === undefined ? undefined : fileDependency(new Path(key), data).fingerprint;
			}
			case "prop": {
				const { path, name } = propKeyParts(key);
				const article = await workspace.article(new Path(path));
				return article
					? propDependency(article.ref.path, name, resolveProp(article, name)).fingerprint
					: undefined;
			}
			case "catalog-settings": {
				const catalog = await workspace.catalog(key);
				return catalog ? catalogSettingsDependency(catalog).fingerprint : undefined;
			}
		}
	};

/** Articles of the catalog's tree, and its fragments, which live beside the tree. */
export const findArticleByPath = async (catalog: ReadonlyCatalog, path: Path): Promise<Article | null> =>
	catalog.findItemByItemPath<Article>(path) ??
	(await catalog.customProviders.fragmentProvider.getArticleList()).find((fragment) =>
		fragment.ref.path.compare(path),
	) ??
	null;

export const snapshotOf = (workspace: Workspace): WorkspaceSnapshot => ({
	article: async (path) => {
		const catalog = await workspace.getBaseCatalogByPath(path)?.upgrade("catalog", true);
		return catalog ? findArticleByPath(catalog, path) : undefined;
	},
	catalog: async (name) => (await workspace.getContextlessCatalog(name)) ?? undefined,
	file: async (path) => {
		try {
			return (await workspace.getFileProvider().readAsBinary(path)) ?? null;
		} catch {
			return undefined;
		}
	},
});
