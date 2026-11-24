import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import ArticleParser from "@core/FileStructue/Article/ArticleParser";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import getCatalogNameWithoutCommitOid from "@ext/git/actions/Revisions/logic/utils/getCatalogNameWithoutCommitOid";
import RestoreFromRevision from "@ext/git/core/RestoreFromRevision/RestoreFromRevision";
import type { RestoreItem } from "@ext/git/core/RestoreFromRevision/restoreState";
import t from "@ext/localization/locale/translate";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import isCatalogReadOnly from "@ext/workspace/utils/isCatalogReadOnly";
import assert from "assert";
import { Command } from "../../types/Command";

const restore: Command<{ ctx: Context; catalogName: string; commit: string; items: RestoreItem[] }, string> =
	Command.create({
		path: "versionControl/restore",

		kind: ResponseKind.plain,

		middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

		async do({ ctx, catalogName, commit, items }) {
			const { wm, parser, parserContextFactory, rp } = this._app;
			const workspace = wm.current();

			// The history panel lists the live catalog's commits even while a revision of it is open.
			const catalog = await workspace.getContextlessCatalog(getCatalogNameWithoutCommitOid(catalogName));
			assert(catalog?.repo?.gvc, `Catalog "${catalogName}" has no repository to return files in`);
			if (await isCatalogReadOnly(this._app, workspace, ctx, catalog))
				throw new DefaultError(t("git.restore.error.read-only"));
			// Aborting the merge resets the work tree, and the returned files would go with it.
			const state = (await catalog.repo.getState()).inner.value;
			if (state === "mergeConflict" || state === "stashConflict")
				throw new DefaultError(t("git.restore.error.merge"));

			const articleParser = new ArticleParser(ctx, parser, parserContextFactory);
			const restorer = new RestoreFromRevision(catalog, workspace.getFileStructure(), articleParser, rp, ctx);
			const [first] = await restorer.restore(commit, items);

			addEvent("restored", Level.Commands, {
				commit,
				catalog: catalog.name,
				files: items.map((item) => item.old),
			});

			// The client opens the returned article: its live address, not the one read from the commit.
			await catalog.update();
			const article = first && catalog.findItemByItemPath(catalog.getItemRefPath(new Path(first)));
			return article ? await catalog.getPathname(article) : "";
		},

		params(ctx, q, body) {
			const { commit, items } = body as { commit: string; items: RestoreItem[] };
			return { ctx, catalogName: q.catalogName, commit, items };
		},
	});

export default restore;
