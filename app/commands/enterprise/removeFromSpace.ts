import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { removeEnterpriseStorage } from "@ext/enterprise/utils/removeEnterpriseStorage";
import { removeEnterpriseCloudStorage } from "@ext/enterprise-cloud/utils/removeEnterpriseCloudStorage";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import { Command } from "../../types/Command";

const removeFromSpace: Command<{ ctx: Context; catalogName: string; repo?: string }, void> = Command.create({
	path: "enterprise/removeFromSpace",

	middlewares: [new AuthorizeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, catalogName, repo }) {
		const { wm, rp, em, enterpriseCloudManager } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getBaseCatalog(catalogName);

		if (catalog) {
			const storage = catalog.repo.storage;
			if (!storage) throw new DefaultError(t("enterprise.delete-resource.error"));

			const source = rp.getSourceData(ctx, await storage.getSourceName());
			const data = await storage.getStorageData(source);

			const cloudConfig = await enterpriseCloudManager.getConfig();
			if (cloudConfig.url && cloudConfig.enabled !== false)
				await removeEnterpriseCloudStorage(cloudConfig.url, data);
			else await removeEnterpriseStorage(em.getConfig().gesUrl, data);
		} else {
			const gesUrl = (await workspace.config()).enterprise?.gesUrl;
			const source = gesUrl
				? getEnterpriseSourceData(rp.getSourceDatas(ctx, workspace.path()), gesUrl)
				: undefined;
			if (!repo || !source?.token) throw new DefaultError(t("enterprise.delete-resource.error"));

			const deleted = await new EnterpriseApi(gesUrl).deleteResource(source.token, repo);
			if (!deleted) throw new DefaultError(t("enterprise.delete-resource.error"));
		}

		await workspace.removeCatalog(catalogName);
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, repo: q.repo };
	},
});

export default removeFromSpace;
