import { getExecutingEnvironment } from "@app/resolveModule/env";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type UserSettings from "@ext/enterprise/types/UserSettings";
import { getGesAutoCloneTarget } from "@ext/enterprise/utils/getGesAutoCloneTarget";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import RefusedCatalogNameError from "@ext/workspace/error/RefusedCatalogNameError";
import assert from "assert";
import { Command } from "../../types/Command";

type CloneCatalogsParams = { ctx: Context; userSettings: UserSettings; redirectOnClone?: string };
export type CloneCatalogsResult = { cloningTargetName: string | null };

const cloneCatalogs: Command<CloneCatalogsParams, CloneCatalogsResult> = Command.create({
	path: "enterprise/cloneCatalogs",

	middlewares: [new DesktopModeMiddleware()],

	kind: ResponseKind.json,

	async do({ ctx, userSettings, redirectOnClone }) {
		const source = userSettings.source;
		assert(source, "Source is required");
		const repos = userSettings.workspace?.git?.source?.repos ?? [];
		const target = getGesAutoCloneTarget(redirectOnClone, repos);
		const orderedRepos = target ? [target.repo, ...repos.filter((repo) => repo !== target.repo)] : repos;
		// The browser and the desktop pull LFS objects on demand, as a catalog cloned from the home page does.
		const env = getExecutingEnvironment();
		const skipLfsPull = env === "web" || env === "tauri";

		for (const repo of orderedRepos) {
			const split = repo.split("/");
			const name = split.pop();
			const group = split.join("/");
			try {
				await this._commands.storage.startClone.do({
					ctx,
					path: new Path(name),
					data: { source: source, group, name } as GitStorageData,
					skipLfsPull,
					...(target?.repo === repo && { redirectOnClone, branch: target.branch }),
				});
			} catch (e) {
				if (!(e instanceof RefusedCatalogNameError)) throw e;
				addEvent("skipped", Level.Important, { repo, error: e.message });
			}
		}
		const cloningTarget = target
			? [...this._app.wm.current().getAllCatalogs()].find(
					([, catalog]) => catalog.props.isCloning && catalog.props.redirectOnClone === redirectOnClone,
				)
			: undefined;
		return { cloningTargetName: cloningTarget?.[0] ?? null };
	},

	params(ctx, _, body) {
		return { ctx, userSettings: body, redirectOnClone: body.redirectOnClone };
	},
});

export default cloneCatalogs;
