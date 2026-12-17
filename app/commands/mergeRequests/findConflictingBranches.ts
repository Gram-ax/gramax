import { OPEN_MERGE_REQUEST_PATH } from "@app/config/const";
import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import { isNoMergeBase } from "@ext/git/core/GitPublish/logic/checkPublishHealth";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";

/** Every request branch adds its own `open.yaml`, but a merge moves it to the archive first: it never conflicts. */
const isRequestFile = (path: string) =>
	path === OPEN_MERGE_REQUEST_PATH.value || path.endsWith(`/${OPEN_MERGE_REQUEST_PATH.value}`);

/**
 * The remote branches the current branch cannot be merged with cleanly, by a merge in memory, each with the files
 * where it cannot.
 */
const findConflictingBranches: Command<
	{ catalogName: string; ctx: Context; branches: string[] },
	Record<string, string[]>
> = Command.create({
	path: "mergeRequests/findConflictingBranches",

	kind: ResponseKind.json,

	async do({ catalogName, ctx, branches }) {
		const catalog = await this._app.wm.current().getContextlessCatalog(catalogName);
		const storage = catalog?.repo?.storage;
		if (!storage) return {};
		const data = this._app.rp.getSourceData(ctx, await storage.getSourceName()) as GitSourceData;
		const conflicting: Record<string, string[]> = {};
		for (const branch of branches) {
			try {
				const conflicts = await catalog.repo.gvc.hasMergeConflictsWithRemoteBranch(`origin/${branch}`, data);
				const files = conflicts.filter((path) => !isRequestFile(path));
				if (files.length > 0) conflicting[branch] = files;
			} catch (e) {
				// A branch not fetched yet or with no common history: nothing to compare. Any other failure is real.
				const notFetched = e instanceof GitError && e.props.errorCode === GitErrorCode.NotFoundError;
				if (!(notFetched || isNoMergeBase(e))) throw e;
			}
		}
		return conflicting;
	},

	params(ctx, q, body) {
		return { catalogName: q.catalogName, ctx, branches: Array.isArray(body) ? body : [] };
	},
});

export default findConflictingBranches;
