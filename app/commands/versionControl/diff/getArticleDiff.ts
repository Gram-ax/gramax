import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import ArticleParser from "@core/FileStructue/Article/ArticleParser";
import type { ArticleDiffResponse } from "@ext/git/core/Diff/logic/live/ArticleDiffResponse";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import { GitVersion } from "@ext/git/core/model/GitVersion";
import { GitTreeScopeParser } from "@ext/versioning/GitTreeScopeParser";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import assert from "assert";

const resolveParentScope = async (gvc: GitVersionControl, scope: string | undefined): Promise<string | null> => {
	const parsed = GitTreeScopeParser.parse(scope);
	if (!parsed || typeof parsed !== "object" || !("commit" in parsed)) return null;
	const parent = await gvc.getParentCommitHash(new GitVersion(parsed.commit));
	return parent ? GitTreeScopeParser.toString({ commit: parent.toString() }) : null;
};

const getArticleDiff: Command<
	{ ctx: Context; catalogName: string; articlePath: Path; scope?: string; oldScope?: string },
	ArticleDiffResponse
> = Command.create({
	path: "versionControl/diff/getArticleDiff",
	kind: ResponseKind.json,
	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware()],

	async do({ ctx, catalogName, articlePath, scope, oldScope }) {
		const { wm, parser, parserContextFactory, sitePresenterFactory } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);
		assert(catalog?.repo.gvc);
		const article = catalog.findItemByItemPath<Article>(articlePath);
		if (!article) return { sideBarData: null, baseline: null };

		let firstCommit = false;
		if (scope && !oldScope) {
			const parent = await resolveParentScope(catalog.repo.gvc, scope);
			firstCommit = !parent;
			oldScope = parent ?? scope;
		}

		const diff = await sitePresenterFactory
			.fromContext(ctx)
			.getDiffArticlePage(article, catalog, { scope, oldScope });
		if (!diff?.sideBarData) return { sideBarData: null, baseline: null };
		const status = diff.sideBarData.data.status;
		if (status === FileStatus.new || status === FileStatus.delete) return { ...diff, baseline: null };

		const articleParser = new ArticleParser(ctx, parser, parserContextFactory);
		const filePath = diff.sideBarData.data.filePath;
		const oldPath = filePath.oldPath ?? filePath.path;
		const baseline = firstCommit
			? null
			: await catalog.repo.diffItemContent.getContent(
					diff.oldScope ?? "HEAD",
					new Path(oldPath),
					articleParser,
					false,
					catalog,
				);
		const revision = scope
			? await catalog.repo.diffItemContent.getContent(
					diff.scope,
					new Path(filePath.path),
					articleParser,
					false,
					catalog,
				)
			: undefined;
		return { ...diff, baseline, revision };
	},

	params(ctx, q) {
		return {
			ctx,
			catalogName: q.catalogName,
			articlePath: new Path(q.articlePath),
			scope: q.scope,
			oldScope: q.oldScope,
		};
	},
});

export default getArticleDiff;
