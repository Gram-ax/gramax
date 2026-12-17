import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import articleEditParse from "@ext/git/core/GitConflict/logic/articleEditParse";
import type { ConflictSide } from "@ext/git/core/GitConflict/model/ArticleConflict";
import settleDeletion from "./logic/settleDeletion";
import settlePlacement from "./logic/settlePlacement";
import settleProperty from "./logic/settleProperty";

export type ArticleDispute = { kind: "deletion" } | { kind: "placement" } | { kind: "property"; key: string };

export type ArticleDisputeResult = { deleted: boolean; redirectTo: string | null };

const NOTHING_DONE: ArticleDisputeResult = { deleted: false, redirectTo: null };

const disputeOf = (kind: string, key: string | undefined): ArticleDispute => {
	if (kind === "deletion" || kind === "placement") return { kind };
	if (kind === "property" && key) return { key, kind };
	throw new Error(`unknown article dispute: ${kind}`);
};

/** One answer to what an article's conflict asks outside its text: whether it stays, where, and its properties. */
const resolveArticleDispute: Command<
	{ ctx: Context; catalogName: string; articlePath: Path; dispute: ArticleDispute; side: ConflictSide },
	ArticleDisputeResult
> = Command.create({
	path: "versionControl/mergeConflict/resolveArticleDispute",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware()],

	async do({ ctx, catalogName, articlePath, dispute, side }) {
		const catalog = await this._app.wm.current().getCatalog(catalogName, ctx);
		const manifest = catalog?.repo?.conflictManifest;
		if (!catalog || !manifest) return NOTHING_DONE;

		const article = await itemAtItemPath<Article>(catalog, articlePath);
		if (!article) return NOTHING_DONE;

		if (dispute.kind === "deletion")
			return { deleted: await settleDeletion(catalog, manifest, article, side), redirectTo: null };

		if (dispute.kind === "property") {
			const parse = articleEditParse(this._app.parser, this._app.parserContextFactory, catalog);
			await settleProperty(parse, catalog, manifest, article, dispute.key, side);
			return NOTHING_DONE;
		}

		const placed = await settlePlacement(catalog, manifest, article, side);
		if (!placed) return NOTHING_DONE;
		const moved = await this._app.wm.current().getCatalog(catalogName, ctx);
		const target = moved && (await itemAtItemPath<Article>(moved, moved.getItemRefPath(new Path(placed))));
		return { deleted: false, redirectTo: target ? await moved.getPathname(target) : null };
	},

	params(ctx, q) {
		return {
			articlePath: new Path(q.path),
			catalogName: q.catalogName,
			ctx,
			dispute: disputeOf(q.dispute, q.key),
			side: q.side as ConflictSide,
		};
	},
});

export default resolveArticleDispute;
