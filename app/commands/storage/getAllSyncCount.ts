import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import { SilentMiddleware } from "@core/Api/middleware/SilentMiddleware";
import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import type Context from "@core/Context/Context";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import getGitErrorText from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import t from "@ext/localization/locale/translate";
import type Storage from "@ext/storage/logic/Storage";
import { Command } from "../../types/Command";

type SyncCount = {
	pull?: number;
	push?: number;
	changed?: number;
	hasChanges?: boolean;
	errorMessage?: string;
	unlisted?: boolean;
};

type SyncCounts = {
	[catalogName: string]: SyncCount;
};

// Storage.fetch counts the changes after fetching; only a failure of the fetch itself has text to show.
const isFetchFailure = (err: unknown): boolean =>
	(err instanceof GitError && err.props.caller === "fetch") ||
	(err instanceof LibGit2Error && err.command === "fetch");

// A pull or a reload holds the catalog's folder, and any git call there breaks its clone. The answer replaces the
// client's whole map, so a held catalog answers with the count its storage gave last.
const lastCounts = new WeakMap<Storage, SyncCount>();

const getAllSyncCount: Command<{ ctx: Context; shouldFetch?: boolean; resetSyncCount?: boolean }, SyncCounts> =
	Command.create({
		path: "storage/getAllSyncCount",

		kind: ResponseKind.json,

		middlewares: [new SilentMiddleware(), new AuthorizeMiddleware(), new DesktopModeMiddleware()],

		async do({ ctx, shouldFetch, resetSyncCount }) {
			const { rp, wm } = this._app;
			const workspace = wm.current();

			const res = {};

			const entries = Array.from(workspace.getAllCatalogs().entries());

			await entries.forEachAsync(async ([name, entry]) => {
				const storage = entry.repo?.storage;
				if (!storage) return;

				if (!tryAcquirePull(name)) {
					const count = lastCounts.get(storage);
					if (count) res[name] = entry.behavior.unlisted ? { ...count, unlisted: true } : count;
					return;
				}

				try {
					const data = rp.getSourceData(ctx, await storage.getSourceName());
					const invalidData = !data || data.isInvalid;

					if (invalidData) {
						res[name] = { errorMessage: t("storage-not-connected") };
						return;
					}

					if (shouldFetch) await storage.fetch(data, false, false);
					if (resetSyncCount) await storage.updateSyncCount();
					const count = await storage.getSyncCount();
					lastCounts.set(storage, count);
					res[name] = entry.behavior.unlisted ? { ...count, unlisted: true } : count;
				} catch (err) {
					if (res[name]) return;

					if (isFetchFailure(err)) {
						res[name] = { errorMessage: getGitErrorText(err, t("unable-to-get-sync-count")) };
					} else if (err instanceof LibGit2Error) {
						if (err.code === GitErrorCode.HealthcheckFailed) {
							res[name] = { errorMessage: t("git.error.broken.healthcheck.title") };
						}
					} else {
						res[name] = { errorMessage: t("unable-to-get-sync-count") };
					}
				} finally {
					releasePull(name);
				}
			}, 2);

			return res;
		},

		params(ctx, q) {
			return { ctx, shouldFetch: q.fetch === "true", resetSyncCount: q.resetSyncCount === "true" };
		},
	});

export default getAllSyncCount;
