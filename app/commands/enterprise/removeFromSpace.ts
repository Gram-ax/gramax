import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { removeEnterpriseStorage } from "@ext/enterprise/utils/removeEnterpriseStorage";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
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

		const cloudConfig = await enterpriseCloudManager.getConfig();
		const cloudEnabled = cloudConfig.url && cloudConfig.enabled !== false;

		if (catalog) {
			const storage = catalog.repo.storage;
			if (!storage) throw new DefaultError(t("enterprise.delete-resource.error"));

			const source = rp.getSourceData(ctx, await storage.getSourceName());
			const data = await storage.getStorageData(source);

			if (cloudEnabled) await removeEnterpriseCloudStorage(cloudConfig.url, data);
			else await removeEnterpriseStorage(em.getConfig().gesUrl, data);
		} else {
			if (!repo) throw new DefaultError(t("enterprise.delete-resource.error"));

			if (cloudEnabled) {
				await new GesCloudApi(cloudConfig.url).deleteGitResources([repo]);
			} else {
				const gesUrl = (await workspace.config()).enterprise?.gesUrl;
				const source = gesUrl
					? getEnterpriseSourceData(rp.getSourceDatas(ctx, workspace.path()), gesUrl)
					: undefined;
				if (!source?.token) throw new DefaultError(t("enterprise.delete-resource.error"));

				const deleted = await new EnterpriseApi(gesUrl).deleteResource(source.token, repo);
				if (!deleted) throw new DefaultError(t("enterprise.delete-resource.error"));
			}
		}

		await workspace.removeCatalog(catalogName);
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, repo: q.repo };
	},
});

export default removeFromSpace;
