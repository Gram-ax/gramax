import type ApplicationCache from "@app/cache/ApplicationCache";
import { type ApplicationCacheScope, ApplicationCacheZone } from "@app/cache/ApplicationCache";
import type MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import type Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type Repository from "@ext/git/core/Repository/Repository";
import { addScopeToFolderPath } from "@ext/versioning/addScopeToPath";
import GitTreeFileProvider from "@ext/versioning/GitTreeFileProvider";

let nextId = 0;

export default class ScopedCatalogs {
	private readonly _id = nextId++;
	private _gitTreeFps: Map<string, GitTreeFileProvider> = new Map();
	private _cacheScopes: Map<string, ApplicationCacheScope> = new Map();

	constructor(
		private _repo: Repository,
		private _cache: ApplicationCache,
	) {}

	getScopedCatalog(catalogPath: Path, fs: FileStructure, scope: TreeReadScope): Promise<Catalog> {
		const scopedPath = GitTreeFileProvider.scoped(catalogPath, scope);
		const cacheScope = { workspacePath: fs.fp.rootPath.value, catalogName: catalogPath.value };
		this._cacheScopes.set(`${cacheScope.workspacePath}\0${cacheScope.catalogName}`, cacheScope);

		const key = `${this._id}\0${scopedPath.value}`;

		return this._cache.getOrCreate(ApplicationCacheZone.Revisions, cacheScope, key, async () => {
			fs.fp.mount(scopedPath, this._getGitTreeFileProvider(catalogPath, fs.fp));
			const scopedCatalog = await fs.getCatalogByPath(scopedPath, false);
			scopedCatalog.setRepository(this._repo, false);
			return scopedCatalog;
		});
	}

	/** Keeps the mounts: they are keyed by path, and another repository object of this folder may read through the same one. */
	invalidateCache() {
		for (const scope of this._cacheScopes.values()) this._cache.invalidateCatalog(scope);
		this._cacheScopes.clear();
		this._gitTreeFps.clear();
	}

	private _getGitTreeFileProvider(catalogPath: Path, fp: MountFileProvider): GitTreeFileProvider {
		const realPath = addScopeToFolderPath(catalogPath);
		if (!this._gitTreeFps.has(realPath.value)) {
			const gitTreeFp = new GitTreeFileProvider(new GitCommands(fp.default(), realPath));
			this._gitTreeFps.set(realPath.value, gitTreeFp);
		}
		return this._gitTreeFps.get(realPath.value);
	}
}
