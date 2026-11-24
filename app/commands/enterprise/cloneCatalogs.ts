import { getExecutingEnvironment } from "@app/resolveModule/env";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type UserSettings from "@ext/enterprise/types/UserSettings";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import RefusedCatalogNameError from "@ext/workspace/error/RefusedCatalogNameError";
import assert from "assert";
import { Command } from "../../types/Command";

const cloneCatalogs: Command<{ ctx: Context; userSettings: UserSettings }, void> = Command.create({
	path: "enterprise/cloneCatalogs",

	middlewares: [new DesktopModeMiddleware()],

	kind: ResponseKind.none,

	async do({ ctx, userSettings }) {
		const source = userSettings.source;
		assert(source, "Source is required");
		const repos = userSettings.workspace?.git?.source?.repos ?? [];
		// The browser and the desktop pull LFS objects on demand, as a catalog cloned from the home page does.
		const env = getExecutingEnvironment();
		const skipLfsPull = env === "web" || env === "tauri";

		for (const repo of repos) {
			const split = repo.split("/");
			const name = split.pop();
			const group = split.join("/");
			try {
				await this._commands.storage.startClone.do({
					ctx,
					path: new Path(name),
					data: { source: source, group, name } as GitStorageData,
					skipLfsPull,
				});
			} catch (e) {
				if (!(e instanceof RefusedCatalogNameError)) throw e;
				addEvent("skipped", Level.Important, { repo, error: e.message });
			}
		}
	},

	params(ctx, _, body) {
		return { ctx, userSettings: body };
	},
});

export default cloneCatalogs;
