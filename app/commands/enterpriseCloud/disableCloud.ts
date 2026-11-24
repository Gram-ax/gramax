import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import { Command } from "../../types/Command";

const disableCloud: Command<void, void> = Command.create({
	path: "enterpriseCloud/disableCloud",

	middlewares: [new DesktopModeMiddleware()],

	kind: ResponseKind.none,

	async do() {
		const { enterpriseCloudManager } = this._app;
		await enterpriseCloudManager.disable();
	},
});

export default disableCloud;
