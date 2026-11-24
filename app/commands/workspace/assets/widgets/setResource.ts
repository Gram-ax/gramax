import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import assertMaxFileSize from "@core/Resource/assertMaxFileSize";
import { isWidgetId, widgetResourceName, widgetResourceSrc } from "@ext/workspace/layout/widgetFiles";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import assert from "assert";

type SetResourcePayload = { workspacePath: WorkspacePath; id: string; name: string; force: boolean; data: Buffer };

/** Answers with the `src` the text block's document refers to the file by. */
const setResource: Command<SetResourcePayload, string> = Command.create({
	path: "workspace/assets/widgets/setResource",
	kind: ResponseKind.plain,
	middlewares: [new DesktopModeMiddleware()],

	async do({ workspacePath, id, name, force, data }) {
		assert(isWidgetId(id), `Widget id '${id}' is not valid`);
		assertMaxFileSize(data.length);
		const widgets = this._app.wm.getWorkspaceAssets(workspacePath).widgets;
		const own = widgetResourceName(id, name);
		if (force && own) {
			await widgets.setResource(id, own, data);
			return widgetResourceSrc(id, own);
		}
		return widgetResourceSrc(id, await widgets.addResource(id, name, data));
	},

	params(_, q, body: { data: Buffer }) {
		return { workspacePath: q.path, id: q.id, name: q.name, force: q.force === "true", data: body.data };
	},
});

export default setResource;
