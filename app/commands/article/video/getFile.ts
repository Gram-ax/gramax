import type Application from "@app/types/Application";
import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type { ByteRangeBody, ByteRangeBusy } from "@core/Api/byteRange";
import type Context from "@core/Context/Context";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { diskPathOf } from "@core/FileProvider/ResourceReadSource";
import { type GitTreeTarget, resolveGitTreeTarget } from "@core/GitLfs/logic/resolveLfsPullTarget";
import safeDecode from "@core/utils/safeDecode";
import type { ResourceRequest } from "@ext/articleProvider/logic/findResourceArticle";
import { branchInfo } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { videoMime } from "@ext/markdown/elements/video/logic/videoFormats";
import findVideoResource from "@ext/media/logic/findVideoResource";
import type { PulledObject } from "@ext/media/logic/PortalVideoFiles";
import readVideoFileState from "@ext/media/logic/readVideoFileState";
import { TREE_BLOB_BUDGET_BYTES, TreeBlobs } from "@ext/media/logic/TreeBlobs";
import { remember } from "@ext/media/stream/remember";
import { readResourceRequest, servesReadableArticleResource } from "../resource/readableArticleResource";
import { portalPull, type Video } from "./portalVideo";

const treeBlobs = new TreeBlobs();
const COMMIT_TTL_MS = 5000;
const MAX_COMMITS = 100;
const commits = new Map<string, { commit: Promise<string | null>; until: number }>();

// A branch moves with every pull: its blob is cached under the commit it stands at now. Not known, it is not cached.
const commitOf = async ({ repo, scope }: GitTreeTarget): Promise<string | null> => {
	if (typeof scope === "object" && "commit" in scope) return scope.commit;
	const name = typeof scope === "object" && "reference" in scope ? scope.reference : null;
	return branchInfo({ repoPath: repo, name }).then(
		({ lastCommitOid }) => lastCommitOid || null,
		() => null,
	);
};

// A player asks hundreds of ranges, and each look at the branch takes the repository's read lock.
const recentCommitOf = (tree: GitTreeTarget): Promise<string | null> => {
	const key = JSON.stringify([tree.repo, tree.scope]);
	const now = Date.now();
	const known = commits.get(key);
	if (known && known.until > now) return known.commit;
	const commit = commitOf(tree);
	remember(commits, key, { commit, until: now + COMMIT_TTL_MS }, MAX_COMMITS);
	return commit;
};

const readTreeFile = async (fp: FileProvider, absolutePath: Path): Promise<Buffer | null> => {
	const { size } = await fp.getStat(absolutePath);
	if (size > TREE_BLOB_BUDGET_BYTES) return null;
	const read = () => fp.readAsBinary(absolutePath);
	const tree = resolveGitTreeTarget(fp, absolutePath);
	const commit = tree && (await recentCommitOf(tree));
	if (!commit) return read();
	return treeBlobs.read(JSON.stringify([tree.repo, commit, absolutePath.value]), size, read);
};

const STORE_FULL_RETRY_SECONDS = 60;

// A download, a video linked as a file, waits for the pull: a link has no status to poll. Its object goes into the
// same bounded store whether the module could stream it or not.
const pulledObject = async (
	app: Application,
	video: Video,
	download: boolean,
	signal: AbortSignal,
): Promise<PulledObject | null> => {
	const files = app.portalVideoFiles;
	if (!files || !video.pointer) return null;
	const { oid, size } = video.pointer;
	const stored = await files.file(oid);
	if (stored) return { file: stored };
	if (!download || !files.fits(size)) return null;
	return files.whenPulled(portalPull(app, video, video.pointer), signal);
};

/**
 * A catalog video the portal holds itself, served by byte ranges. An LFS object is the media module's to stream, unless
 * the portal had to pull it into its own store. A file of a git tree (a version, a bare repository) is read whole,
 * through `TreeBlobs`.
 */
const getFile: Command<
	{ ctx: Context; catalogName: string; download: boolean; signal: AbortSignal } & ResourceRequest,
	ByteRangeBody | ByteRangeBusy | undefined
> = Command.create({
	path: "article/video/getFile",

	kind: ResponseKind.byteRange,

	catalogReadAlternative: servesReadableArticleResource(readResourceRequest),

	async do({ ctx, catalogName, download, signal, ...request }) {
		const resource = await findVideoResource(this._app, ctx, catalogName, request);
		if ("refused" in resource) {
			addEvent("refused", Level.Internal, { reason: resource.refused });
			return;
		}

		const { absolutePath } = resource;
		const fp = this._app.wm.current().getFileProvider();
		const file = await readVideoFileState(fp, absolutePath);
		const attachment = download ? safeDecode(request.src.nameWithExtension) : undefined;
		const mime = videoMime(request.src.extension);
		if (file.kind === "pointer") {
			const pointer = { oid: file.oid, size: file.size };
			const video = { ctx, catalogName, request, resource, pointer };
			const object = await pulledObject(this._app, video, download, signal);
			if (object && "file" in object) return { mime, file: object.file, attachment };
			// Room comes back as the store forgets objects nobody watched lately.
			if (object && "refused" in object && object.refused === "no_space")
				return { retryAfterSeconds: STORE_FULL_RETRY_SECONDS };
		}
		if (file.kind !== "content") {
			addEvent("not-served", Level.Internal, { path: absolutePath.value, file: file.kind });
			return;
		}

		const path = diskPathOf(fp, absolutePath);
		if (path) return { mime, path, attachment };
		const content = await readTreeFile(fp, absolutePath);
		if (content) return { mime, content, attachment };
		addEvent("not-served", Level.Internal, { path: absolutePath.value, file: "too-large" });
	},

	params(ctx, q, _body, signal) {
		return {
			ctx,
			catalogName: q.catalogName,
			download: q.download === "true",
			signal: signal ?? new AbortController().signal,
			...readResourceRequest(q),
		};
	},
});

export default getFile;
