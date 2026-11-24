import resolveEveryClass, {
	type ConflictSiblings,
} from "@app/commands/versionControl/mergeConflict/logic/resolveEveryClass";
import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";

type ResolveAllConflictsArgs = {
	ctx: Context;
	catalogName: string;
	resolution: "mine" | "incoming";
};

const resolveAllConflicts: Command<ResolveAllConflictsArgs, void> = Command.create({
	path: "article/resolveAllConflicts",
	kind: ResponseKind.json,
	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, catalogName, resolution }) {
		const catalog = await this._app.wm.current().getCatalog(catalogName, ctx);
		if (!catalog) return;

		const commands = this._commands as unknown as ConflictSiblings;
		await catalog.repo.events.emit("resolve-git-conflicts", { catalog, resolution });
		await resolveEveryClass(commands, ctx, catalog, resolution);
	},

	params(ctx, q, body) {
		const resolution = (body as { resolution?: unknown })?.resolution;
		if (resolution !== "mine" && resolution !== "incoming") throw new Error("Invalid conflict resolution");
		return { ctx, catalogName: q.catalogName, resolution };
	},
});

export default resolveAllConflicts;
