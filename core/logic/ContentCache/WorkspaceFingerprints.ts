import {
	articleDependency,
	articleFingerprint,
	catalogSettingsDependency,
	type Dependency,
	fileDependency,
	fragmentDependency,
	fragmentKeyParts,
	missingArticle,
	propDependency,
	propKeyParts,
	templateDependency,
	templateKeyParts,
} from "@core/ContentCache/Dependency";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { FileMark } from "@core/FileStructue/backend/FileStructureBackend";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { resolveProp } from "@core/FileStructue/Item/ItemPropsUtils";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import { hasNotReadyScope } from "@ext/articleProvider/logic/ArticleScopes";
import { splitScopedFolderPath } from "@ext/versioning/addScopeToPath";
import { GitTreeScopeParser } from "@ext/versioning/GitTreeScopeParser";
import type { Workspace } from "@ext/workspace/Workspace";

/** What the workspace holds now: `null` where there is nothing, `undefined` where it can't tell. */
export interface WorkspaceSnapshot {
	article(path: Path): Promise<Article | null | undefined>;
	catalog(name: string): Promise<ReadonlyCatalog | undefined>;
	file(path: Path): Promise<string | Uint8Array | null | undefined>;
	/** What the scan's listing saw at `path`: `null` for nothing there, `undefined` where it did not look. */
	fileMark?(path: Path): Promise<FileMark | null | undefined>;
}

export type CurrentDependencies = (dependency: Dependency) => Promise<Dependency | undefined>;

/**
 * The dependency a parse would record now, taken without parsing; `undefined` when it can't be. An article whose
 * file kept the signature it was parsed under is not read: its text is the one hashed then, its props are today's.
 */
export const workspaceDependencies =
	(workspace: WorkspaceSnapshot): CurrentDependencies =>
	async (dependency) => {
		const { kind, key } = dependency;
		switch (kind) {
			case "article": {
				const article = await workspace.article(new Path(key));
				if (article === undefined) return undefined;
				if (article === null) return missingArticle(new Path(key));
				const { signature, textHash } = dependency;
				if (signature && textHash && article.diskSignature === signature)
					return { ...dependency, fingerprint: articleFingerprint(article, textHash) };
				return articleDependency(article, await article.getContent());
			}
			case "fragment": {
				const { catalogName, scope, id } = fragmentKeyParts(key);
				const catalog = await workspace.catalog(catalogName);
				if (!catalog) return undefined;
				const queriedScopes: string[] = [];
				const { resolved, unavailable } = await ArticleProvider.lookup(catalog, "fragment", id, scope, (name) =>
					queriedScopes.push(name),
				);
				if (
					unavailable.length ||
					(await hasNotReadyScope(
						catalog.articleScopes,
						resolved ? queriedScopes.slice(0, -1) : queriedScopes,
					))
				)
					return undefined;
				return fragmentDependency(catalog, scope, id, resolved);
			}
			case "file": {
				const path = new Path(key);
				const mark = await workspace.fileMark?.(path);
				if (mark === null) return fileDependency(path, null);
				if (mark?.signature && mark.signature === dependency.signature) return dependency;
				const data = await workspace.file(path);
				if (data === undefined) return undefined;
				// The listing came before this read: a file changed in between gets a new signature, never this one.
				return {
					...fileDependency(path, data),
					...(data !== null && mark?.signature && { signature: mark.signature }),
				};
			}
			case "template": {
				const { catalogName, id } = templateKeyParts(key);
				const catalog = await workspace.catalog(catalogName);
				if (!catalog) return undefined;
				const queriedScopes: string[] = [];
				const { resolved, unavailable } = await ArticleProvider.lookup(
					catalog,
					"template",
					id,
					undefined,
					(name) => queriedScopes.push(name),
				);
				if (
					unavailable.length ||
					(await hasNotReadyScope(
						catalog.articleScopes,
						resolved ? queriedScopes.slice(0, -1) : queriedScopes,
					))
				)
					return undefined;
				return templateDependency(catalog, id, resolved);
			}
			case "prop": {
				const { path, name } = propKeyParts(key);
				const article = await workspace.article(new Path(path));
				return article ? propDependency(article.ref.path, name, resolveProp(article, name)) : undefined;
			}
			case "catalog-settings": {
				const catalog = await workspace.catalog(key);
				return catalog ? catalogSettingsDependency(catalog) : undefined;
			}
		}
	};

/** Articles of the catalog's tree, and its fragments, which live beside the tree. */
export const findArticleByPath = async (catalog: ReadonlyCatalog, path: Path): Promise<Article | null> =>
	catalog.findItemByItemPath<Article>(path) ??
	(await catalog.customProviders.fragmentProvider.getArticleList()).find((fragment) =>
		fragment.ref.path.compare(path),
	) ??
	(await catalog.customProviders.templateProvider.findArticleByPath(path)) ??
	null;

export const snapshotOf = (workspace: Workspace): WorkspaceSnapshot => ({
	article: async (path) => {
		const catalog = await workspace.getBaseCatalogByPath(path)?.upgrade("catalog", true);
		if (catalog) return findArticleByPath(catalog, path);
		for (const entry of workspace.getAllCatalogs().values()) {
			const scoped = splitScopedFolderPath(entry.basePath, path);
			if (!scoped || scoped.folderName === entry.basePath.nameWithExtension) continue;
			const expectedPath = entry.basePath.parentDirectoryPath.join(new Path(scoped.folderName));
			let owner: ReadonlyCatalog;
			try {
				const scope = scoped.folderName.slice(entry.basePath.nameWithExtension.length);
				owner = await workspace.getContextlessCatalog(`${entry.name}${scope}`);
				if (owner?.basePath.compare(entry.basePath) && owner.repo) {
					const published = await owner.repo.scopedCatalogs.getScopedCatalog(
						entry.basePath,
						workspace.getFileStructure(),
						GitTreeScopeParser.parse(decodeURIComponent(scope.slice(1))),
					);
					owner = await published.load();
				}
			} catch {
				return undefined;
			}
			return owner?.basePath.compare(expectedPath) ? findArticleByPath(owner, path) : undefined;
		}
		return undefined;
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

/** The workspace as `snapshotOf` sees it, with `catalog`'s own articles and settings taken from `catalog` itself. */
export const snapshotWithin = (catalog: ReadonlyCatalog, workspace: Workspace): WorkspaceSnapshot => {
	const outside = snapshotOf(workspace);
	return {
		...outside,
		article: (path) =>
			path.value.startsWith(`${catalog.basePath.value}/`)
				? findArticleByPath(catalog, path)
				: outside.article(path),
		catalog: (name) => (name === catalog.name ? Promise.resolve(catalog) : outside.catalog(name)),
	};
};
