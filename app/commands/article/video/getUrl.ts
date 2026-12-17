import { getExecutingEnvironment } from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import resolveWorkspaceGitProxy from "@app/utils/resolveWorkspaceGitProxy";
import type Context from "@core/Context/Context";
import { RustFs } from "@core/FileProvider/DiskFileProvider/DFPIntermediateCommands";
import type IoError from "@core/FileProvider/DiskFileProvider/DFPIOError";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { diskPathOf } from "@core/FileProvider/ResourceReadSource";
import type { LfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import { resolveGitLfsSourceData } from "@core/GitLfs/logic/pullGitLfsObjects";
import { resolveLfsObjectFile } from "@core/GitLfs/logic/resolveLfsObjectFile";
import { isVideoSizeLimited, MAX_FILE_SIZE } from "@core/Resource/assertMaxFileSize";
import Url from "@core-ui/ApiServices/Types/Url";
import type { ResourceRequest } from "@ext/articleProvider/logic/findResourceArticle";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { videoMime } from "@ext/markdown/elements/video/logic/videoFormats";
import type { InAppMedia } from "@ext/media/logic/createInAppMedia";
import findVideoResource from "@ext/media/logic/findVideoResource";
import { gitLfsRemote } from "@ext/media/logic/lfsRemote";
import readVideoFileState from "@ext/media/logic/readVideoFileState";
import { TREE_BLOB_BUDGET_BYTES } from "@ext/media/logic/TreeBlobs";
import { editorTicketEndpoint, requestVideoTicket } from "@ext/media/logic/ticketEndpoint";
import type { VideoSource } from "@ext/media/model/VideoSource";
import type { MediaStream } from "@ext/media/stream";
import {
	readResourceRequest,
	resourceRequestQuery,
	servesReadableArticleResource,
} from "../resource/readableArticleResource";
import getFile from "./getFile";
import { portalStream, streamingOf, type Video } from "./portalVideo";
import prepareFile from "./prepareFile";

const commandUrl = (app: Application, path: string, { catalogName, request }: Video) =>
	Url.fromBasePath(`/api/${path}`, app.conf.basePath.value, {
		catalogName,
		...resourceRequestQuery(request),
	}).toString();

// Its play waits on `prepareFile` until the portal's git has pulled the object; the link itself does not expire.
const pulledFileSource = async (app: Application, video: Video, { oid, size }: LfsPointer): Promise<VideoSource> => {
	const files = app.portalVideoFiles;
	if (!files?.fits(size)) return { kind: "unavailable" };
	const url = commandUrl(app, getFile.path, video);
	if (await files.file(oid)) return { kind: "file", url };
	files.allowPull(oid);
	const statusUrl = commandUrl(app, prepareFile.path, video);
	return { kind: "ticket", url, statusUrl, expiresAt: Number.MAX_SAFE_INTEGER, prepareOnPlay: true };
};

const portalSource = async (app: Application, media: MediaStream, video: Video): Promise<VideoSource> => {
	const { resource, pointer } = video;
	if (pointer) return (await portalStream(app, media, video, pointer)) ?? pulledFileSource(app, video, pointer);

	const fp = app.wm.current().getFileProvider();
	const isTreeFile = !diskPathOf(fp, resource.absolutePath);
	if (isTreeFile && (await fp.getStat(resource.absolutePath)).size > TREE_BLOB_BUDGET_BYTES) {
		addEvent("tree-file-too-large", Level.Internal, { path: resource.absolutePath.value });
		return { kind: "unavailable" };
	}
	return { kind: "file", url: commandUrl(app, getFile.path, video) };
};

const desktopSource = async (app: Application, media: InAppMedia, video: Video): Promise<VideoSource> => {
	const { ctx, request, resource, pointer } = video;
	const { owner: catalog, absolutePath } = resource;
	const fp = app.wm.current().getFileProvider();
	if (!pointer) {
		const path = diskPathOf(fp, absolutePath);
		if (!path) return { kind: "download" };
		const size = async () => (await fp.getStat(absolutePath)).size;
		return media.file({ path, mime: videoMime(request.src.extension), size });
	}

	const streaming = await streamingOf(video, pointer);
	if (!streaming) return { kind: "download" };
	const source = await resolveGitLfsSourceData({ catalog, ctx, rp: app.rp });
	if (!source) return { kind: "download" };
	const localFile = () => resolveLfsObjectFile({ fp, catalog, absolutePath, ctx, rp: app.rp });
	return media.stream(gitLfsRemote(streaming.remote, source), streaming.object, localFile);
};

const LOCKED_RETRIES = 2;
const LOCKED_RETRY_MS = 500;

// A file git is still hashing stays locked for a moment; it is asked again rather than read whole.
const openStoredFile = async (fs: RustFs, path: string, retries = LOCKED_RETRIES): Promise<File | null> => {
	try {
		return await fs.storedFile(path);
	} catch (error) {
		if (retries === 0 || (error as IoError).code !== "Locked") return null;
		await new Promise((resolve) => setTimeout(resolve, LOCKED_RETRY_MS));
		return openStoredFile(fs, path, retries - 1);
	}
};

// The wasm worker answers the OPFS `File` itself, which the player reads by ranges.
const storedFileSource = async (app: Application, absolutePath: Path): Promise<VideoSource | null> => {
	if (getExecutingEnvironment() !== "web") return null;
	const fp = app.wm.current().getFileProvider();
	const disk = fp instanceof MountFileProvider ? fp.at(absolutePath) : fp;
	if (!(disk instanceof DiskFileProvider)) return null;
	const file = await openStoredFile(RustFs.disk(disk.rootPath.value), disk.toAbsolute(absolutePath));
	return file ? { kind: "file", url: URL.createObjectURL(file) } : { kind: "unavailable" };
};

const webSource = async (app: Application, video: Video): Promise<VideoSource> => {
	const { ctx, resource, pointer } = video;
	if (!pointer) return (await storedFileSource(app, resource.absolutePath)) ?? { kind: "download" };
	// The web app's git pulls and smudges an object whole inside its wasm heap, which the upload limit guards.
	const wholeRead = (): VideoSource =>
		isVideoSizeLimited() && pointer.size > MAX_FILE_SIZE ? { kind: "unavailable" } : { kind: "download" };
	const streaming = await streamingOf(video, pointer);
	if (!streaming) return wholeRead();

	const workspace = app.wm.current();
	const config = await workspace.config();
	const gesUrl = config.enterprise?.gesUrl ?? config.enterpriseCloud?.url;
	const gitProxyUrl = getExecutingEnvironment() === "web" ? resolveWorkspaceGitProxy(app.settings, workspace) : null;
	const endpoint = editorTicketEndpoint(streaming.remote, gesUrl, gitProxyUrl);
	const source = await resolveGitLfsSourceData({ catalog: resource.owner, ctx, rp: app.rp });
	if (!endpoint || !source?.token) return wholeRead();
	const ticketed = await requestVideoTicket(endpoint, source, streaming.object);
	return ticketed.kind === "download" ? wholeRead() : ticketed;
};

const getUrl: Command<{ ctx: Context; catalogName: string } & ResourceRequest, VideoSource> = Command.create({
	path: "article/video/getUrl",

	kind: ResponseKind.json,

	catalogReadAlternative: servesReadableArticleResource(readResourceRequest),

	async do({ ctx, catalogName, ...request }) {
		const resource = await findVideoResource(this._app, ctx, catalogName, request);
		if ("refused" in resource) return { kind: resource.refused };

		const fp = this._app.wm.current().getFileProvider();
		const file = await readVideoFileState(fp, resource.absolutePath);
		if (file.kind === "missing") return { kind: "missing" };
		const pointer = file.kind === "pointer" ? { oid: file.oid, size: file.size } : null;
		const video = { ctx, catalogName, request, resource, pointer };

		const { portalMedia, getInAppMedia } = this._app;
		if (portalMedia) return portalSource(this._app, portalMedia, video);
		const inAppMedia = await getInAppMedia?.();
		if (inAppMedia) return desktopSource(this._app, inAppMedia, video);
		return webSource(this._app, video);
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, ...readResourceRequest(q) };
	},
});

export default getUrl;
