import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import type Path from "@core/FileProvider/Path/Path";
import PathUtils from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import conflictAuthor from "@ext/git/core/GitConflict/logic/conflictAuthor";
import isIncomingDeletion from "@ext/git/core/GitConflict/logic/incomingDeletion";
import type { PropertyDispute } from "@ext/git/core/GitConflict/logic/mergeProperties";
import isMineDeletion from "@ext/git/core/GitConflict/logic/mineDeletion";
import { placementPlaces } from "@ext/git/core/GitConflict/logic/pairBothMoved";
import type {
	ArticleConflictRecord,
	ArticleMoveRecord,
	ConflictSide,
	IncomingCommit,
} from "@ext/git/core/GitConflict/model/ArticleConflict";

export type ArticlePlacementState = {
	/** Folder titles each side put it under, from the catalog root down. */
	mine: string[];
	incoming: string[];
	/** The article, or the folder it moved with. */
	title: string;
	folder: boolean;
	/** Articles that go wherever this one goes. */
	count: number;
	decided: ConflictSide | null;
};

export type IncomingConflictSource = {
	commitOid: string;
	path: string;
};

export type ArticleConflictState = {
	disputes: PropertyDispute[];
	incomingCommit: IncomingCommit | null;
	incomingSource: IncomingConflictSource | null;
	/** The other side has no version of this article at all: it deleted the file. */
	incomingDeleted: boolean;
	mineDeleted: boolean;
	/** The reader agreed to let it go: it is on screen until the operation is finished. */
	deleteOnFinish: boolean;
	/** The reader kept it; the answer can still be changed. */
	deletionKept: boolean;
	move: ArticleMoveRecord | null;
	placement: ArticlePlacementState | null;
};

const titleAt = (catalog: ReadonlyCatalog, dir: string) => {
	// A folder's index is in the catalog's own tree, never in a provider's directory.
	const item = catalog.findItemByItemPath(catalog.getItemRefPath(new PathUtils(`${dir}/_index.md`)));
	return item?.getTitle() || dir.split("/").at(-1) || dir;
};

const folderTitles = (catalog: ReadonlyCatalog, dir: string) => {
	const parts = dir ? dir.split("/") : [];
	return parts.map((_, index) => titleAt(catalog, parts.slice(0, index + 1).join("/")));
};

const placementState = (
	catalog: ReadonlyCatalog,
	article: Article,
	record: ArticleConflictRecord,
	files: Record<string, ArticleConflictRecord>,
): ArticlePlacementState | null => {
	const { placement } = record;
	if (!placement) return null;
	const places = placementPlaces(placement);
	const folder = places.moved !== placement.mine.split("/").at(-1);
	return {
		count: Object.values(files).filter((file) => file.placement?.group === placement.group).length,
		decided: placement.decided ?? null,
		folder,
		incoming: folderTitles(catalog, places.incoming),
		mine: folderTitles(catalog, places.mine),
		title: folder ? titleAt(catalog, places.movedInMine) : article.getTitle(),
	};
};

const getArticleConflictState: Command<
	{ ctx: Context; catalogName: string; articlePath: Path },
	ArticleConflictState | null
> = Command.create({
	path: "versionControl/mergeConflict/getArticleConflictState",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware()],

	async do({ ctx, catalogName, articlePath }) {
		const catalog = await this._app.wm.current().getCatalog(catalogName, ctx);
		const manifest = catalog?.repo?.conflictManifest;
		if (!catalog || !manifest) return null;

		const article = await itemAtItemPath<Article>(catalog, articlePath);
		if (!article) return null;

		const path = catalog.getRepositoryRelativePath(article.ref).value;
		const { files, moves } = await manifest.read();
		const record = files[path];
		const move = moves[path];
		if (!record && !move) return null;

		return {
			deleteOnFinish: !!record?.deleteOnFinish,
			deletionKept: record?.deleteOnFinish === false,
			disputes: record?.properties ?? [],
			incomingCommit: conflictAuthor(record),
			incomingSource: record?.incoming
				? { commitOid: record.incomingCommit.oid, path: record.incoming.path }
				: null,
			incomingDeleted: !!record && isIncomingDeletion(record),
			mineDeleted: !!record && isMineDeletion(record),
			move: move ?? null,
			placement: record ? placementState(catalog, article, record, files) : null,
		};
	},

	params(ctx, q) {
		return { articlePath: new PathUtils(q.path), catalogName: q.catalogName, ctx };
	},
});

export default getArticleConflictState;
