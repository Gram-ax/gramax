import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import { SilentMiddleware } from "@core/Api/middleware/SilentMiddleware";
import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import type Context from "@core/Context/Context";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import getGitErrorText, { getGitErrorCode } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import t from "@ext/localization/locale/translate";
import { InvalidSourceData } from "@ext/storage/logic/SourceDataProvider/error/InvalidSourceData";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import type Storage from "@ext/storage/logic/Storage";
import { Command } from "../../types/Command";

export type SyncCount = {
	pull?: number;
	push?: number;
	changed?: number;
	hasChanges?: boolean;
	errorMessage?: string;
	unlisted?: boolean;
	/** Not counted by this request: a pull or a reload held the catalog. The counts, if any, are older. */
	held?: boolean;
};

export type SyncCounts = {
	[catalogName: string]: SyncCount;
};

const isFetchFailure = (err: unknown): boolean =>
	(err instanceof GitError && err.props.caller === "fetch") ||
	(err instanceof LibGit2Error && err.command === "fetch");

// Storage.fetch counts the changes right after fetching, so what it throws can be the count's own failure.
const fetchFailureText = async (storage: Storage, data: SourceData): Promise<string | undefined> => {
	try {
		await storage.fetch(data, false, false);
	} catch (err) {
		if (isFetchFailure(err)) return getGitErrorText(err, t("unable-to-get-sync-count"));
		if (err instanceof InvalidSourceData) return t("unable-to-get-sync-count");
		throw err;
	}
};

// A pull or a reload holds the catalog's folder, and any git call there breaks its clone.
const lastCounts = new WeakMap<Storage, SyncCount>();

const getAllSyncCount: Command<{ ctx: Context; shouldFetch?: boolean; resetSyncCount?: boolean }, SyncCounts> =
	Command.create({
		path: "storage/getAllSyncCount",

		kind: ResponseKind.json,

		middlewares: [new SilentMiddleware(), new AuthorizeMiddleware(), new DesktopModeMiddleware()],

		async do({ ctx, shouldFetch, resetSyncCount }) {
			const { rp, wm } = this._app;
			const workspace = wm.current();

			const res: SyncCounts = {};

			const entries = Array.from(workspace.getAllCatalogs().entries());

			await entries.forEachAsync(async ([name, entry]) => {
				const storage = entry.repo?.storage;
				if (!storage) return;

				const listed = (count: SyncCount) => (entry.behavior.unlisted ? { ...count, unlisted: true } : count);

				if (!tryAcquirePull(name)) {
					res[name] = listed({ ...lastCounts.get(storage), held: true });
					return;
				}

				try {
					const data = rp.getSourceData(ctx, await storage.getSourceName());
					const errorMessage =
						!data || data.isInvalid
							? t("storage-not-connected")
							: shouldFetch
								? await fetchFailureText(storage, data)
								: undefined;
					// Stays as the answer if the local count fails as well.
					if (errorMessage) res[name] = { errorMessage };

					if (resetSyncCount) await storage.updateSyncCount();
					const count = await storage.getSyncCount();
					lastCounts.set(storage, count);
					res[name] = listed(errorMessage ? { ...count, errorMessage } : count);
				} catch (err) {
					if (res[name]) return;

					if (isFetchFailure(err)) {
						res[name] = { errorMessage: getGitErrorText(err, t("unable-to-get-sync-count")) };
					} else if (err instanceof LibGit2Error || err instanceof GitError) {
						const code = getGitErrorCode(err);
						if (code === GitErrorCode.HealthcheckFailed) {
							res[name] = { errorMessage: t("git.error.broken.healthcheck.title") };
						} else if (code === GitErrorCode.NoMergeBaseError) {
							res[name] = { errorMessage: t("git.error.no-merge-base.title") };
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
