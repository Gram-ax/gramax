import { ResponseKind } from "@app/types/ResponseKind";
import { getHttpsRepositoryUrl } from "@components/libs/utils";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import { parseBody } from "@core/Api/middleware/utils";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import isCatalogDirName from "@core/FileStructue/isCatalogDirName";
import parseStorageUrl from "@core/utils/parseStorageUrl";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import getUrlFromGitStorageData from "@ext/git/core/GitStorage/utils/getUrlFromGitStorageData";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import t from "@ext/localization/locale/translate";
import { configureCatalogPermission, configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import isGitSourceType from "@ext/storage/logic/SourceDataProvider/logic/isGitSourceType";
import getStorageNameByData from "@ext/storage/logic/utils/getStorageNameByData";
import type CloneArgs from "@ext/storage/models/CloneArgs";
import type { CloneOptions } from "@ext/storage/models/CloneArgs";
import type StorageData from "@ext/storage/models/StorageData";
import RefusedCatalogNameError from "@ext/workspace/error/RefusedCatalogNameError";
import { Command } from "../../types/Command";

/** The owner of a catalog may clone it again, but only from the remote it was cloned from, over the same protocol. */
const clonesFromRemoteOf = async (catalog: BaseCatalog, data: unknown): Promise<boolean> => {
	const storage = catalog.repo.storage;
	const cloneData = data as Partial<GitStorageData> | undefined;
	if (!storage || !isGitSourceType(cloneData?.source?.sourceType)) return false;

	const requested = parseStorageUrl(getHttpsRepositoryUrl(getUrlFromGitStorageData(cloneData as GitStorageData)));
	const registered = parseStorageUrl(await storage.getUrl());
	return (
		!!requested.domain &&
		requested.protocol === registered.protocol &&
		requested.domain === registered.domain &&
		requested.group === registered.group &&
		requested.name === registered.name
	);
};

/** Only a git clone can be re-run from the card, so only it keeps its arguments. */
const makeCloneArgs = (data: StorageData, options: CloneOptions): CloneArgs | undefined => {
	if (!isGitSourceType(data.source?.sourceType)) return undefined;
	return {
		url: getUrlFromGitStorageData(data as GitStorageData),
		sourceName: getStorageNameByData(data.source),
		...options,
	};
};

const startClone: Command<
	{
		ctx: Context;
		path: Path;
		data: StorageData;
		redirectOnClone?: string;
		deleteIfExists?: boolean;
	} & CloneOptions,
	{ alreadyExist: boolean }
> = Command.create({
	path: "storage/startClone",

	kind: ResponseKind.json,

	middlewares: [
		new AuthorizeMiddleware(),
		new WorkspacePermissionMiddleware(configureWorkspacePermission, {
			permission: configureCatalogPermission,
			param: "path",
			allows: (req, catalog) =>
				clonesFromRemoteOf(catalog, (parseBody(req.body) as { data?: unknown } | undefined)?.data),
		}),
		new ReloadConfirmMiddleware(),
	],

	async do({ ctx, path: requestedPath, data, branch, isBare, skipLfsPull, redirectOnClone, deleteIfExists }) {
		if (!isCatalogDirName(requestedPath.value))
			throw new RefusedCatalogNameError(t("catalog.error.unreadable-name"));
		const workspace = await this._app.wm.currentOrDefault();
		const { rp } = this._app;

		const fs = workspace.getFileStructure();

		if (redirectOnClone) workspace.getAllCatalogs().forEach((c) => delete c.props.redirectOnClone);

		const cloneArgs = makeCloneArgs(data, { branch, isBare, skipLfsPull });
		const readEntry = (path: Path) =>
			fs.getCatalogEntryByPath(path, false, { isCloning: true, redirectOnClone, cloneArgs });
		const requested = await readEntry(requestedPath);
		const baseCatalog = await workspace.getBaseCatalog(requested.name);

		// A clone done again names the catalog, which may live in a folder other than its name.
		const isCloneAgain =
			deleteIfExists && baseCatalog && (await rp.isSameRepository(data, baseCatalog.repo.storage));
		const path = isCloneAgain ? baseCatalog.basePath : requestedPath;
		const entry = path === requestedPath ? requested : await readEntry(path);

		const nameError = isCloneAgain
			? workspace.reservedCatalogNameError(entry.name, path)
			: workspace.cloneFolderError(entry.name, path);
		if (nameError) throw new RefusedCatalogNameError(nameError);

		// The request joins a clone of the catalog that is going: nothing of it is deleted, no second one starts.
		const subject = cloneSubject(workspace.path(), entry.name);
		if (rp.findGoingClone(subject)) {
			if (redirectOnClone && baseCatalog) baseCatalog.props.redirectOnClone = redirectOnClone;
			return { alreadyExist: false };
		}

		if (!deleteIfExists && baseCatalog) {
			const storage = baseCatalog.repo.storage;
			if (!storage) return { alreadyExist: false };

			await rp.validateEqualCatalogNames(ctx, path, data, storage);
			return { alreadyExist: true };
		}

		if (deleteIfExists && baseCatalog) {
			if (!baseCatalog.basePath.compare(path)) throw new DefaultError(t("catalog.error.already-exist"));
			await workspace.removeCatalogByPath(path, true);
		}

		workspace.addCatalogEntry(entry);

		const authServiceUrl = this._app.settings.resolveServices(workspace)?.auth?.endpoint;
		void rp.clone(
			fs,
			path,
			subject,
			data,
			isBare,
			branch,
			skipLfsPull,
			async (_, isCancelled) => {
				const workspace = this._app.wm.current(); // at this point workspace can be changed

				const exist = await fs.fp.exists(path);

				if (isCancelled || !exist) {
					await workspace.removeCatalog(entry.name, false);
					return true;
				}

				await workspace.loadCatalogByPath(path, (catalog) => {
					delete catalog.props.isCloning;
					delete catalog.props.cloneCancelDisabled;
					delete catalog.props.redirectOnClone;
					delete catalog.props.cloneArgs;
				});
			},
			authServiceUrl,
		);

		return { alreadyExist: false };
	},

	params(ctx, q, body) {
		return {
			ctx,
			path: new Path(q.path),
			data: body.data,
			branch: q.branch ? q.branch : null,
			isBare: q.isBare ? q.isBare === "true" : false,
			redirectOnClone: body.redirectOnClone,
			deleteIfExists: q.deleteIfExists ? q.deleteIfExists === "true" : false,
			skipLfsPull: q.skipLfsPull ? q.skipLfsPull === "true" : false,
		};
	},
});

export default startClone;
