import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import ArticleParser from "@core/FileStructue/Article/ArticleParser";
import getCatalogNameWithoutCommitOid from "@ext/git/actions/Revisions/logic/utils/getCatalogNameWithoutCommitOid";
import { addLivePathnames } from "@ext/git/core/Diff/logic/addLivePathnames";
import DiffTreeCreator from "@ext/git/core/Diff/logic/DiffTreeCreator";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import type { WithMergeBase } from "@ext/VersionControl/model/Diff";
import isCatalogReadOnly from "@ext/workspace/utils/isCatalogReadOnly";

const emptyDiffTree: WithMergeBase<DiffTree> = { data: [], overview: {}, mergeBase: "" };

const getDiffTree: Command<
	{ catalogName: string; ctx: Context; oldScope: TreeReadScope; newScope?: TreeReadScope },
	WithMergeBase<DiffTree>
> = Command.create({
	path: "versionControl/diff/getDiffTree",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware()],

	async do({ catalogName, ctx, oldScope, newScope }) {
		const { sitePresenterFactory, wm, parser, parserContextFactory } = this._app;
		const workspace = wm.current();

		// catalogName can arrive null when the caller (e.g. a still-mounted revisions-compare
		// view) fires this after navigating to a page whose catalog no longer resolves — return
		// an empty diff instead of asserting, matching the `statuses` command's convention.
		const catalog = await workspace.getContextlessCatalog(catalogName);
		if (!catalog) return emptyDiffTree;

		const fs = workspace.getFileStructure();
		const articleParser = new ArticleParser(ctx, parser, parserContextFactory);

		const diffTreeCreator = new DiffTreeCreator(
			articleParser,
			fs,
			sitePresenterFactory.fromContext(ctx),
			catalog,
			oldScope,
			newScope,
		);

		const diffTree = await diffTreeCreator.getDiffTree();
		// A catalog open on a commit is the commit's tree: "live" means the catalog the commit belongs to.
		const liveCatalog = await workspace.getContextlessCatalog(getCatalogNameWithoutCommitOid(catalogName));
		if (newScope && liveCatalog) await addLivePathnames(liveCatalog, diffTree.data);
		const isLiveReadOnly = !liveCatalog || (await isCatalogReadOnly(this._app, workspace, ctx, liveCatalog));

		return { ...diffTree, mergeBase: diffTreeCreator.getMergeBase(), isCatalogReadOnly: isLiveReadOnly };
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		const oldScope = JSON.parse(q.oldScope);
		const newScope = q.newScope ? JSON.parse(q.newScope) : undefined;
		return { ctx, catalogName, oldScope, newScope };
	},
});

export default getDiffTree;
