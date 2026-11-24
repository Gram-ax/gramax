import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import { CACHE_DIR, MODULITH_BASE } from "@ext/serach/modulith/consts";
import CloudUploadStatus from "@ext/static/logic/CloudUploadStatus";
import convertCatalogLink from "@ext/static/logic/convertCatalogLink";
import { WorkspaceLfsPointerPuller } from "@ext/static/logic/LfsPointerPuller";
import VersionedCloudApi from "@ext/static/logic/VersionedCloudApi";
import ZipFileProvider from "@ext/static/logic/ZipFileProvider";
import assert from "assert";
import type { DirectoryInfoBasic } from "../../../../apps/cli/src/logic/initialDataUtils/types";
import StaticSiteBuilder from "../../../../apps/cli/src/logic/StaticSiteBuilder";
import { Command } from "../../../types/Command";

const uploadStatic: Command<{ ctx: Context; catalogName: string }, void> = Command.create({
	path: "catalog/cloud/upload",
	kind: ResponseKind.none,

	middlewares: [new DesktopModeMiddleware()],

	async do({ ctx, catalogName }) {
		const baseCatalogName = BaseCatalog.parseName(catalogName).name;
		const wasReadOnly = this._app.conf.isReadOnly;
		try {
			this._app.conf.isReadOnly = true;
			const { wm, sitePresenterFactory } = this._app;
			const workspace = wm.current();

			const catalog = await workspace.getContextlessCatalog(baseCatalogName);
			const zipFileProvider = await ZipFileProvider.create();
			const cloudServiceUrl = this._app.conf.services.cloud.url;
			if (!cloudServiceUrl) throw new Error("Cloud service URL is not set");
			const cloudApi = new VersionedCloudApi(cloudServiceUrl);
			if (!(await cloudApi.getServerState())) throw new DefaultError(t("cloud.error.failed-to-connect"));

			const { htmlTemplate, baseUrl } = await cloudApi.getTemplateHtml();
			const modulithBasePath = new Path(baseCatalogName).join(MODULITH_BASE);
			const getCache = {
				fp: () => {
					const cacheFileProvider = ZipFileProvider.createWithExistingZip(zipFileProvider.zip);
					cacheFileProvider.setRootPath(modulithBasePath.join(CACHE_DIR));
					const articleStorageFileProvider = ZipFileProvider.createWithExistingZip(zipFileProvider.zip);
					articleStorageFileProvider.setRootPath(modulithBasePath);
					return { cacheFileProvider, articleStorageFileProvider };
				},
				tree: () => {
					zipFileProvider.setRootPath(modulithBasePath);
					const files = zipFileProvider.currentFolder.file(new RegExp(/.*/));
					const filePaths = files.map((f) => f.name);
					const directoryTree = StaticSiteBuilder.buildDirectoryTreeFromPaths(filePaths)
						?.children?.[0] as DirectoryInfoBasic;

					assert(directoryTree.name === baseCatalogName);

					const treeToMerge = directoryTree.children[0] as DirectoryInfoBasic;
					zipFileProvider.setRootPath(new Path(""));
					return treeToMerge;
				},
			};
			const staticSiteBuilder = new StaticSiteBuilder({
				fp: zipFileProvider,
				app: this._app,
				html: htmlTemplate,
				getCache,
				lfs: new WorkspaceLfsPointerPuller(workspace.getFileProvider(), catalog, ctx, this._app.rp),
			});

			const getCustomStyleCommand = this._commands.workspace.assets.getCustomStyle;
			const customStyles = await getCustomStyleCommand.do({ workspacePath: workspace.path() });
			await staticSiteBuilder.generate(catalog, new Path(), { customStyles, baseUrl });

			const buffer = await zipFileProvider.zip.generateAsync({ type: "nodebuffer" });

			await cloudApi.uploadStatic(baseCatalogName, buffer);

			const catalogLink = (await sitePresenterFactory.fromContext(ctx).serializeCatalogProps(catalog)).link;
			const convertedCatalogLink = convertCatalogLink(baseCatalogName, catalogLink);
			await cloudApi.uploadCatalogLink(baseCatalogName, convertedCatalogLink);
		} finally {
			CloudUploadStatus.delete(baseCatalogName);
			this._app.conf.isReadOnly = wasReadOnly;
		}
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName };
	},
});

export default uploadStatic;
