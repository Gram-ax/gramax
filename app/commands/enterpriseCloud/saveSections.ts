import { ResponseKind } from "@app/types/ResponseKind";
import type { HomeLayoutEditScope, HomeSections } from "@components/HomePage/utils/homeLayoutTypes";
import { mergeWorkspaceLayoutItems } from "@components/HomePage/utils/mergeSections";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import assert from "assert";
import { Command } from "../../types/Command";

type SaveSectionsPayload = { sections: HomeSections; scope: HomeLayoutEditScope };

const saveSections: Command<SaveSectionsPayload, void> = Command.create({
	path: "enterpriseCloud/saveSections",

	kind: ResponseKind.none,

	middlewares: [new DesktopModeMiddleware()],

	async do({ sections, scope }) {
		const { wm } = this._app;
		const config = wm.getWorkspaceConfig(wm.current().path()).config.inner();
		const gesCloudUrl = config.enterpriseCloud?.url;
		assert(gesCloudUrl, "GES Cloud workspace is not active");

		await new GesCloudApi(gesCloudUrl).saveWorkspaceLayout(
			scope,
			mergeWorkspaceLayoutItems(config, sections, scope),
		);
		await this._commands.workspace.saveSections.do({ sections, scope });
	},

	params(_ctx, _q, body) {
		return body;
	},
});

export default saveSections;
