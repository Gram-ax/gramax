import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import { getMainBranch, isMainBranchProtected } from "@ext/enterprise/utils/mainBranch";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import type { RepositoryMergeConflictState } from "@ext/git/core/Repository/state/RepositoryState";
import t from "@ext/localization/locale/translate";
import { AuthorizeMiddleware } from "../../../../core/logic/Api/middleware/AuthorizeMiddleware";
import type Context from "../../../../core/logic/Context/Context";
import { Command } from "../../../types/Command";

export type MergeIntoParams = {
	ctx: Context;
	catalogName: string;
	branchName: string;
	deleteAfterMerge: boolean;
	validateMerge?: boolean;
	squash?: boolean;
	isMergeRequest?: boolean;
};

const mergeInto: Command<MergeIntoParams, MergeData> = Command.create({
	path: "versionControl/branch/mergeInto",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, catalogName, branchName, deleteAfterMerge, validateMerge, squash, isMergeRequest }) {
		const { rp, wm } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);
		const storage = catalog?.repo.storage;
		if (!storage) return;

		// A merge that stops on a conflict there could only be finished by publishing into the branch
		// nobody may publish into: it would stay open with no way out.
		if (
			!isMergeRequest &&
			isMainBranchProtected(ctx.user, catalog) &&
			getMainBranch(ctx.user, catalog) === branchName
		) {
			const values = { branch: branchName };
			throw new DefaultError(
				t("git.merge.error.protected-target.body", values),
				undefined,
				{
					messageTemplate: { key: "git.merge.error.protected-target.body", values },
					titleTemplate: { key: "git.merge.error.protected-target.title", values: {} },
				},
				false,
				t("git.merge.error.protected-target.title"),
			);
		}

		const sourceData = rp.getSourceData(ctx, await storage.getSourceName());
		const mergeResult = await catalog.repo.merge({
			data: sourceData,
			targetBranch: branchName,
			deleteAfterMerge,
			validateMerge,
			squash,
			isMergeRequest,
		});

		const state = await catalog.repo.getState();
		if (!mergeResult.length) await catalog.update();

		const isOk = !mergeResult.length;
		return isOk
			? { ok: true }
			: {
					ok: false,
					mergeFiles: mergeResult,
					reverseMerge: (state.inner as RepositoryMergeConflictState).data.reverseMerge,
					caller: MergeConflictCaller.Branch,
				};
	},

	params(ctx, q) {
		return {
			ctx,
			deleteAfterMerge: q.deleteAfterMerge === "true",
			catalogName: q.catalogName,
			branchName: q.branchName,
			squash: q.squash === "true",
		};
	},
});

export default mergeInto;
