import { ResponseKind } from "@app/types/ResponseKind";
import type { HomeSections } from "@components/HomePage/utils/homeLayoutTypes";
import { mergeWorkspaceLayoutItems } from "@components/HomePage/utils/mergeSections";
import { withWorkspaceLayoutItems } from "@components/HomePage/utils/workspaceLayout";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import { Command } from "../../types/Command";

type SaveSectionsPayload = { sections: HomeSections; scope: "personal" | "global" };

const saveSections: Command<SaveSectionsPayload, void> = Command.create({
	path: "workspace/saveSections",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware()],

	async do(payload) {
		const wm = this._app.wm;
		const workspace = await wm.current();
		const { config } = wm.getWorkspaceConfig(workspace.path());
		const current = config.inner();

		const { sections, scope } = payload;
		const isGlobal = (!current.enterprise?.gesUrl && !current.enterpriseCloud?.url) || scope === "global";
		const layoutScope = isGlobal ? "global" : "personal";
		const items = mergeWorkspaceLayoutItems(current, sections, layoutScope);
		const next = withWorkspaceLayoutItems(current, items, layoutScope);

		config.update(next);
		await config.save();
	},

	params(_ctx, _q, body) {
		return body;
	},
});

export default saveSections;
