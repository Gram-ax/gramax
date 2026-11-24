import type Application from "@app/types/Application";
import { ResponseKind } from "@app/types/ResponseKind";
import type { HomeLayoutEditScope, HomeSections } from "@components/HomePage/utils/homeLayoutTypes";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { GesError } from "@ext/enterprise/errors/GesError";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import WorkspaceLayoutChanged from "@ext/workspace/error/WorkspaceLayoutChanged";
import { layoutWidgets, validateHomeSections } from "@ext/workspace/layout/validateHomeSections";
import { resolveWorkspaceLayout } from "@ext/workspace/layout/workspaceLayout";
import assert from "assert";
import { Command } from "../../types/Command";
import { prepareCloudLayoutSave } from "../workspace/prepareHomeLayoutSave";
import { rememberSavedWidgets, withWidgetHashes } from "./savedWidgetVersions";

type SaveSectionsPayload = { ctx: Context; sections: HomeSections; scope: HomeLayoutEditScope };

const uploadLayout = async (
	app: Application,
	ctx: Context,
	gesCloudUrl: string,
	sections: HomeSections,
	scope: HomeLayoutEditScope,
) => {
	try {
		const api = new GesCloudApi(gesCloudUrl);
		const { items, widgets } = await prepareCloudLayoutSave(app, ctx, sections, scope, api);
		return { widgets, hashes: await api.saveWorkspaceLayout(scope, items, widgets) };
	} catch (error) {
		if (error instanceof GesError && error.code === "workspace-layout-changed")
			throw new WorkspaceLayoutChanged(scope);
		if (error instanceof GesError && error.code === "widget-storage-unavailable")
			throw new DefaultError(t("widget-storage-save-unavailable"), undefined, { logCause: false }, true);
		throw error;
	}
};

const saveSections: Command<SaveSectionsPayload, void> = Command.create({
	path: "enterpriseCloud/saveSections",

	kind: ResponseKind.none,

	middlewares: [new DesktopModeMiddleware()],

	async do({ ctx, sections, scope }) {
		const { wm } = this._app;
		const path = wm.current().path();
		const config = wm.getWorkspaceConfig(path).config.inner();
		const gesCloudUrl = config.enterpriseCloud?.url;
		assert(gesCloudUrl, "GES Cloud workspace is not active");
		const layout = resolveWorkspaceLayout(config);
		const previous = scope === "global" ? layout.items : (layout.personal?.items ?? layout.items);
		assert(!validateHomeSections(sections, layoutWidgets(previous)), "Invalid home layout");

		const saved = await uploadLayout(this._app, ctx, gesCloudUrl, sections, scope);
		await this._commands.workspace.saveSections.do({
			ctx,
			sections: withWidgetHashes(sections, saved.hashes),
			scope,
		});
		await rememberSavedWidgets(wm.getWorkspaceAssets(path).widgets, saved);
	},

	params(ctx, _q, body) {
		return { ...body, ctx };
	},
});

export default saveSections;
