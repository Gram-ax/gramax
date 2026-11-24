import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import namedCause from "@ext/errorHandlers/logic/namedCause";
import type ClientGitBranchData from "@ext/git/actions/Branch/model/ClientGitBranchData";
import type { MergeRequest } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type { CheckoutIfMissingResult } from "@ext/git/core/Repository/Repository";
import t from "@ext/localization/locale/translate";
import { Command } from "../../../types/Command";

const reset: Command<{ ctx: Context; catalogName: string }, ClientGitBranchData[]> = Command.create({
	path: "versionControl/branch/reset",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, catalogName }) {
		const { rp, wm, conf } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getContextlessCatalog(catalogName);
		if (!catalog) return;

		// On DocPortal the repository is the server's own: a reader only lists the branches it already has, and
		// fetching stays with the server's auto-pull.
		if (!conf.isReadOnly) {
			const storage = catalog.repo.storage;
			const data = rp.getSourceData(ctx, await storage.getSourceName()) as GitSourceData;
			const isBare = catalog.repo.isBare;
			let checkout: CheckoutIfMissingResult = { hasCheckout: false };
			if (isBare) {
				if (storage && !data.isInvalid) await storage.fetch(data);
				checkout = await catalog.repo.checkoutIfCurrentBranchNotExist(data);
			}
			if (storage && !data.isInvalid) await storage.fetch(data, isBare);
			if (checkout.hasCheckout) {
				throw new DefaultError(
					t("git.branch.error.not-found-reload"),
					namedCause(
						"versionControl/branch/reset",
						`branch '${checkout.missingBranch}' is gone from the remote; checked out '${checkout.checkedOutBranch}'`,
					),
					{ titleTemplate: { key: "git.branch.error.has-been-deleted.title", values: {} } },
				);
			}
		}

		const gvc = catalog.repo.gvc;
		const headCommitHash = await gvc.getHeadCommit();

		const list = await catalog.repo.mergeRequests.list({ cached: false });
		const mrs = list.reduce(
			(acc, mr) => {
				acc[mr.sourceBranchRef] = mr;
				return acc;
			},
			{} as Record<string, MergeRequest>,
		);

		return (await gvc.resetBranches()).map(
			(b): ClientGitBranchData => ({
				...b.getData(),
				mergeRequest: mrs[b.toString()],
				branchHashSameAsHead: b.getData().lastCommitOid === headCommitHash.toString(),
			}),
		);
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		return { ctx, catalogName };
	},
});

export default reset;
