import type { ClientGitStatus } from "@app/commands/versionControl/statuses";
import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { getArticlePathWithoutCommitOid } from "@ext/git/actions/Revisions/logic/utils/getArticlePathWithoutCommitOid";
import getCatalogNameWithoutCommitOid from "@ext/git/actions/Revisions/logic/utils/getCatalogNameWithoutCommitOid";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import getScopedItemPath from "@ext/git/core/ScopedCatalogs/getScopedItemPath";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import assert from "assert";

const getChangedArticlePaths = (statuses: ClientGitStatus[]): Path[] =>
	statuses
		.filter((change) => change.status !== FileStatus.delete && change.path.endsWith(".md"))
		.map((change) => new Path(change.path));

const findRevisionArticle = (
	catalog: Catalog,
	revisionCatalog: Catalog,
	changed: Path[],
	articlePath: Path,
): Article | undefined => {
	const find = (path: Path) => {
		const revisionPath = getScopedItemPath(catalog, revisionCatalog, path);
		return revisionPath ? revisionCatalog.findItemByItemPath<Article>(revisionPath) : undefined;
	};
	if (changed.some((path) => path.value === articlePath.value)) return find(articlePath);
	return changed.map(find).find(Boolean) ?? find(articlePath);
};

const getRevisions: Command<
	{ ctx: Context; catalogName: string; commitOid: string; articlePath: string; oldCommitOid?: string },
	string
> = Command.create({
	path: "versionControl/revision/getRevisionPathname",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware()],

	async do({ ctx, catalogName, commitOid, articlePath, oldCommitOid }) {
		const { wm } = this._app;
		const workspace = wm.current();

		const catalogNameWithoutCommitOid = getCatalogNameWithoutCommitOid(catalogName);
		const currentArticlePath = new Path(getArticlePathWithoutCommitOid(articlePath));
		const catalog = await workspace.getContextlessCatalog(catalogNameWithoutCommitOid);
		assert(catalog?.repo?.gvc);

		const headCommit = await catalog.repo.gvc.getHeadCommit();
		if (!oldCommitOid && (commitOid === "HEAD" || headCommit.toString() === commitOid)) {
			return await catalog.getPathname(catalog.findItemByItemPath(currentArticlePath));
		}

		const scope: TreeReadScope = oldCommitOid
			? { oldCommit: { commit: oldCommitOid }, newCommit: { commit: commitOid } }
			: { commit: commitOid };

		const scopedCatalog = await catalog.repo.scopedCatalogs.getScopedCatalog(
			catalog.basePath,
			workspace.getFileStructure(),
			scope,
		);

		assert(scopedCatalog);

		if (oldCommitOid) {
			const scopedPath = getScopedItemPath(catalog, scopedCatalog, currentArticlePath);
			return await scopedCatalog.getPathname(scopedCatalog.findItemByItemPath<Article>(scopedPath));
		}

		const statuses = await this._commands.versionControl.statuses.do({
			ctx,
			catalogName: catalogNameWithoutCommitOid,
			commitOid,
		});
		const changed = getChangedArticlePaths(statuses);
		return await scopedCatalog.getPathname(
			findRevisionArticle(catalog, scopedCatalog, changed, currentArticlePath),
		);
	},

	params(ctx, q) {
		const commitOid = q.commitOid;
		const articlePath = q.articlePath;
		const oldCommitOid = q.oldCommitOid;
		return { ctx, catalogName: q.catalogName, commitOid, articlePath, oldCommitOid };
	},
});

export default getRevisions;
