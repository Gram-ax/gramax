import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import Path from "@core/FileProvider/Path/Path";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { DOCUMENT_SIZE_LIMIT_BYTES, IMG_FILE_TYPES } from "@ext/git/actions/Publish/model/consts";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { isBinaryBuffer } from "@ext/git/core/GitConflict/logic/isBinaryBuffer";
import readConflictSnapshotBytes from "@ext/git/core/GitConflict/logic/readConflictSnapshotBytes";
import type { FrozenConflictSide, IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";

export type ConflictFileSide = {
	oid: string;
	/** Bytes of the frozen side, which is all a binary has to tell one version from the other. */
	size: number;
	/** The side itself, when it is text small enough to put in front of the reader. */
	content?: string;
	path?: string;
	scope?: TreeReadScope;
	imageUrl?: string;
	loading?: boolean;
};

export type FileConflict = {
	path: string;
	mine: ConflictFileSide | null;
	incoming: ConflictFileSide | null;
	incomingCommit: IncomingCommit | null;
	/** Decided by the bytes, not by the name: a file can be text and have no extension at all. */
	isBinary: boolean;
};

const MAX_FALLBACK_IMAGE_BYTES = 20 * 1024 * 1024;
const getFileConflict: Command<{ ctx: Context; catalogName: string; path: string }, FileConflict | null> =
	Command.create({
		path: "versionControl/mergeConflict/getFileConflict",

		kind: ResponseKind.json,

		middlewares: [new AuthorizeMiddleware()],

		async do({ ctx, catalogName, path }) {
			const workspace = this._app.wm.current();
			const fp = workspace.getFileProvider?.() ?? null;
			const catalog = await workspace.getCatalog(catalogName, ctx);
			const manifest = catalog?.repo?.conflictManifest;
			if (!catalog || !manifest) return null;

			const state = (await catalog.repo.getState()).inner;
			if (state.value !== "mergeConflict" && state.value !== "stashConflict") return null;

			const conflict = state.data.conflictFiles.find((file) => file.path === path);
			if (!conflict) return null;

			const ext = new Path(path).extension?.toLowerCase() ?? "";
			const isImage = Boolean(ext && IMG_FILE_TYPES.includes(ext));
			const imageMime = isImage ? (MimeTypes[ext as keyof typeof MimeTypes] ?? `image/${ext}`) : null;
			const isStashReapply = state.value === "stashConflict" && Boolean(state.data.stashReapplyFailed);
			const headOid =
				state.value === "mergeConflict" ? (await catalog.repo.gvc?.getHeadCommit?.())?.toString() : null;
			const mineScope: TreeReadScope | undefined =
				state.value === "stashConflict"
					? state.data.stashHash && !isStashReapply
						? { commit: state.data.stashHash }
						: undefined
					: headOid
						? { commit: headOid }
						: undefined;
			const incomingScope: TreeReadScope | undefined =
				!isStashReapply && conflict.incomingCommit?.oid ? { commit: conflict.incomingCommit.oid } : undefined;

			const sideOf = async (side: FrozenConflictSide | null | undefined, scope: TreeReadScope | undefined) => {
				if (!side) return null;
				let resolved: Awaited<ReturnType<typeof readConflictSnapshotBytes>>;
				try {
					resolved = await readConflictSnapshotBytes({
						fp,
						manifest,
						repoPath: catalog.repo.path,
						side,
					});
				} catch (error) {
					if (isNotFound(error)) return null;
					throw error;
				}
				if (!resolved) return null;
				return {
					binary: !resolved.isLfsPointer && isBinaryBuffer(resolved.bytes),
					bytes: resolved.bytes,
					isLfsPointer: resolved.isLfsPointer,
					lfsMissing: resolved.lfsMissing,
					oid: side.oid,
					path: side.path,
					scope,
					size: resolved.size,
				};
			};

			const [mine, incoming] = await Promise.all([
				sideOf(conflict.mineFallback, mineScope),
				sideOf(conflict.incoming, incomingScope),
			]);
			const sides = [mine, incoming].filter(Boolean);
			const isBinary = sides.some((side) => side.binary || side.isLfsPointer);
			const readable = !isBinary && !isImage && sides.every((side) => side.size <= DOCUMENT_SIZE_LIMIT_BYTES);

			const present = (side: typeof mine): ConflictFileSide | null =>
				side && {
					oid: side.oid,
					size: side.size,
					...(readable ? { content: side.bytes.toString("utf8") } : {}),
					...(isImage
						? {
								path: side.path,
								...(side.scope
									? { scope: side.scope }
									: imageMime && !side.lfsMissing && side.size <= MAX_FALLBACK_IMAGE_BYTES
										? { imageUrl: `data:${imageMime};base64,${side.bytes.toString("base64")}` }
										: {}),
							}
						: {}),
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
