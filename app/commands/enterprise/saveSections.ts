import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import type { HomeSections } from "@ext/workspace/layout/homeLayoutTypes";
import { layoutWidgets, validateHomeSections } from "@ext/workspace/layout/validateHomeSections";
import { resolveWorkspaceLayout } from "@ext/workspace/layout/workspaceLayout";
import assert from "assert";
import { Command } from "../../types/Command";
import { prepareHomeLayoutSave } from "../workspace/prepareHomeLayoutSave";

const saveSections: Command<{ ctx: Context; sections: HomeSections }, void> = Command.create({
	path: "enterprise/saveSections",

	kind: ResponseKind.none,

	async do({ ctx, sections }) {
		const workspace = await this._app.wm.current();
		const workspaceId = workspace.path();
		const config = this._app.wm.getWorkspaceConfig(workspaceId).config.inner();
		const gesUrl = config.enterprise?.gesUrl;
		const enterpriseSource = getEnterpriseSourceData(this._app.rp.getSourceDatas(ctx, workspaceId), gesUrl);

		assert(gesUrl && enterpriseSource?.token, "Enterprise workspace authentication is unavailable");

		const previous = resolveWorkspaceLayout(config).items;
		const broken = validateHomeSections(sections, layoutWidgets(previous));
		if (broken) throw new DefaultError(t("home-layout-invalid"));

		const { items, widgets } = await prepareHomeLayoutSave(this._app, ctx, sections, "global");
		const api = new EnterpriseApi(gesUrl);
		await api.saveWorkspaceLayout(enterpriseSource.token, items, widgets);
		await this._commands.workspace.saveSections.do({ ctx, sections, scope: "global" });
	},

	params(ctx, _q, body: HomeSections | { sections: HomeSections }) {
		return { ctx, sections: Array.isArray(body) ? body : body.sections };
	},
});

export default saveSections;
