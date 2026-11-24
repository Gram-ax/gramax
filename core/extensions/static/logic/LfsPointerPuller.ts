import type Context from "@core/Context/Context";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import { isLikelyLfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import { pullLfsResourceIfPointer } from "@core/GitLfs/logic/pullLfsResourceIfPointer";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import t from "@ext/localization/locale/translate";

/**
 * Gives the static build the real content of an LFS file whose read gave its pointer. The build copies
 * files past `ResourceManager`, so the lazy LFS loader of the editor never sees these reads.
 */
export interface LfsPointerPuller {
	/** Throws when the object cannot be had: a pointer must not reach the site. */
	pull(path: Path, pointer: Buffer): Promise<Buffer>;
}

/** Pulls with the credentials the workspace holds for the catalog's storage, as the editor does. */
export class WorkspaceLfsPointerPuller implements LfsPointerPuller {
	constructor(
		private _fp: FileProvider,
		private _catalog: BaseCatalog,
		private _ctx: Context,
		private _rp: RepositoryProvider,
	) {}

	async pull(path: Path): Promise<Buffer> {
		await pullLfsResourceIfPointer({
			fp: this._fp,
			catalog: this._catalog,
			absolutePath: path,
			ctx: this._ctx,
			rp: this._rp,
		});

		// The pull is silent when the workspace has no credentials for the storage: the pointer stays.
		const content = await this._fp.readAsBinary(path);
		if (!content || isLikelyLfsPointer(content))
			throw new DefaultError(t("cloud.error.lfs-object-missing").replace("{{path}}", path.value));
		return content;
	}
}
