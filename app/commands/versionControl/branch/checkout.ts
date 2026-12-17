import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { getArticlePathWithoutCommitOid } from "@ext/git/actions/Revisions/logic/utils/getArticlePathWithoutCommitOid";
import getCatalogNameWithoutCommitOid from "@ext/git/actions/Revisions/logic/utils/getCatalogNameWithoutCommitOid";
import hasOpenConflicts from "@ext/git/core/GitConflict/logic/hasOpenConflicts";
import t from "@ext/localization/locale/translate";
import { Command } from "../../../types/Command";

const checkout: Command<
	{ ctx: Context; catalogName: string; branch: string; articlePath: Path; transferChanges: boolean },
	string
> = Command.create({
	path: "versionControl/branch/checkout",

	kind: ResponseKind.plain,

	middlewares: [new AuthorizeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, catalogName, branch, articlePath, transferChanges }) {
		const { rp, logger, wm } = this._app;
		const workspace = wm.current();

		const catalogNameWithoutCommitOid = getCatalogNameWithoutCommitOid(catalogName);
		const articlePathWithoutCommitOid = new Path(getArticlePathWithoutCommitOid(articlePath.value));
		const catalog = await workspace.getContextlessCatalog(catalogNameWithoutCommitOid);
		if (!catalog) return;
		// The conflict belongs to an operation holding this branch's stash, frozen sides and index.
		// Leaving for another branch takes all three somewhere they mean nothing, and stashing an
		// index with unmerged entries resets it first — the conflict itself would be gone.
		if (await hasOpenConflicts(catalog.repo)) throw new Error(t("git.publish.catalog-has-conflicts"));
		const source = rp.getSourceData(ctx, await catalog.repo.storage.getSourceName());
		await catalog.repo.checkout({
			data: source,
			branch,
			transferChanges,
			onCheckout: (branch) => logger.logInfo(`Checkout to "${branch}".`),
			onPull: () => logger.logInfo(`Pulled in "${catalogNameWithoutCommitOid}", branch: ${branch}.`),
		});

		const currentArticle = catalog.findItemByItemPath<Article>(articlePathWithoutCommitOid);
		if (currentArticle && (await workspace.getFileProvider().exists(currentArticle.ref.path)))
			await currentArticle.reloadFromDisk(catalog);
		return await catalog.getPathname(currentArticle);
	},

	params(ctx, q) {
		const branch = decodeURIComponent(q.branch);
		const catalogName = q.catalogName;
		const articlePath = new Path(q.articlePath);
		const transferChanges = q.transferChanges !== "false";
		return { ctx, branch, catalogName, articlePath, transferChanges };
	},
});

export default checkout;
