import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import { DOCUMENT_SIZE_LIMIT_BYTES } from "@ext/git/actions/Publish/model/consts";
import type { FrozenConflictSide, IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";

export type ConflictFileSide = {
	oid: string;
	/** Bytes of the frozen side, which is all a binary has to tell one version from the other. */
	size: number;
	/** The side itself, when it is text small enough to put in front of the reader. */
	content?: string;
};

export type FileConflict = {
	path: string;
	mine: ConflictFileSide | null;
	incoming: ConflictFileSide | null;
	incomingCommit: IncomingCommit | null;
	/** Decided by the bytes, not by the name: a file can be text and have no extension at all. */
	isBinary: boolean;
};

/** The rule git itself uses: a zero byte near the start means nothing can show this side by side. */
const SNIFF_BYTES = 8000;
const looksBinary = (bytes: Buffer) => bytes.subarray(0, SNIFF_BYTES).includes(0);

const getFileConflict: Command<{ ctx: Context; catalogName: string; path: string }, FileConflict | null> =
	Command.create({
		path: "versionControl/mergeConflict/getFileConflict",

		kind: ResponseKind.json,

		middlewares: [new AuthorizeMiddleware()],

		async do({ ctx, catalogName, path }) {
			const workspace = this._app.wm.current();
			const catalog = await workspace.getCatalog(catalogName, ctx);
			const manifest = catalog?.repo?.conflictManifest;
			if (!catalog || !manifest) return null;

			const state = (await catalog.repo.getState()).inner;
			if (state.value !== "mergeConflict" && state.value !== "stashConflict") return null;

			const conflict = state.data.conflictFiles.find((file) => file.path === path);
			if (!conflict) return null;

			const sideOf = async (side: FrozenConflictSide | null | undefined) => {
				if (!side) return null;
				let bytes: Buffer;
				try {
					bytes = await manifest.readSnapshotAsBinary(side);
				} catch (error) {
					if (isNotFound(error)) return null;
					throw error;
				}
				return { binary: looksBinary(bytes), bytes, oid: side.oid, size: bytes.length };
			};

			const [mine, incoming] = await Promise.all([sideOf(conflict.mineFallback), sideOf(conflict.incoming)]);
			const sides = [mine, incoming].filter(Boolean);
			// One side of text and one of bytes is still a file nothing can show side by side.
			const isBinary = sides.some((side) => side.binary);
			const readable = !isBinary && sides.every((side) => side.size <= DOCUMENT_SIZE_LIMIT_BYTES);

			const present = (side: typeof mine): ConflictFileSide | null =>
				side && {
					oid: side.oid,
					size: side.size,
					...(readable ? { content: side.bytes.toString("utf8") } : {}),
				};

			if (!mine && !incoming) return null;

			return {
				incoming: present(incoming),
				incomingCommit: conflict.incomingCommit ?? null,
				isBinary,
				mine: present(mine),
				path,
			};
		},

		params(ctx, q) {
			return { catalogName: q.catalogName, ctx, path: q.path };
		},
	});

export default getFileConflict;
