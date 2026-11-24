import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import type { CatalogSummary } from "@ext/workspace/UnintializedWorkspace";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import assert from "assert";
import { isArticleMoveTargetReady } from "../article/moveTarget";

const getUninitializedCatalogList: Command<
	{ ctx: Context; workspacePath: WorkspacePath; onlyReady?: boolean },
	{ catalogSummary: CatalogSummary[] }
> = Command.create({
	path: "workspace/getUninitializedCatalogList",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware()],

	async do({ workspacePath, onlyReady }) {
		if (onlyReady) {
			const workspace = this._app.wm.current();
			assert(workspace.path() === workspacePath, "Article moves only support the current workspace");
			const catalogSummary: CatalogSummary[] = [];
			for (const entry of Array.from(workspace.getAllCatalogs().values())) {
				if (await isArticleMoveTargetReady(this._app, workspace, entry))
					catalogSummary.push({ name: entry.name, title: entry.props.title || entry.name });
			}
			return { catalogSummary };
		}
		const workspace = await this._app.wm.getUnintializedWorkspace(workspacePath);

		return { catalogSummary: await workspace.getCatalogSummary() };
	},

	params(ctx, q) {
		return { ctx, workspacePath: q.workspacePath, onlyReady: q.onlyReady === "true" };
	},
});

export default getUninitializedCatalogList;
