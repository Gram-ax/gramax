import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { LfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import { resolveGitLfsSourceData } from "@core/GitLfs/logic/pullGitLfsObjects";
import { resolveLfsObjectFile } from "@core/GitLfs/logic/resolveLfsObjectFile";
import Url from "@core-ui/ApiServices/Types/Url";
import type { ResourceRequest } from "@ext/articleProvider/logic/findResourceArticle";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { STREAMED_VIDEO_EXTENSIONS, streamableMime } from "@ext/markdown/elements/video/logic/videoFormats";
import type { VideoResource } from "@ext/media/logic/findVideoResource";
import { type CatalogRemote, catalogRemote } from "@ext/media/logic/lfsRemote";
import type { PortalVideoPull } from "@ext/media/logic/PortalVideoFiles";
import { issuePortalTicket } from "@ext/media/logic/portalTicket";
import type { VideoSource } from "@ext/media/model/VideoSource";
import { MEDIA_ROUTE, type MediaObject, type MediaStream } from "@ext/media/stream";

export type Video = {
	ctx: Context;
	catalogName: string;
	request: ResourceRequest;
	resource: VideoResource;
	/** The catalog holds only the LFS pointer of the file. */
	pointer: LfsPointer | null;
};

export const streamingOf = async (
	{ request, resource }: Video,
	pointer: LfsPointer,
): Promise<{ object: MediaObject; remote: CatalogRemote } | null> => {
	const mime = streamableMime(request.src.extension);
	const remote = catalogRemote(await resource.owner.repo?.storage?.getUrl());
	if (mime && remote) return { object: { ...pointer, mime }, remote };
	addEvent("not-streamable", Level.Internal, { extension: request.src.extension, remote: !!remote });
	return null;
};

/** The source the portal's media module streams the object by; `null` when the portal has to read it itself. */
export const portalStream = async (
	app: Application,
	media: MediaStream,
	video: Video,
	pointer: LfsPointer,
): Promise<VideoSource | null> => {
	const streaming = await streamingOf(video, pointer);
	if (!streaming) return null;
	const { ctx, resource } = video;
	const source = await resolveGitLfsSourceData({ catalog: resource.owner, ctx, rp: app.rp });
	const mediaPath = Url.fromBasePath(MEDIA_ROUTE, app.conf.basePath.value).toString();
	const reader = ctx.user.isLogged ? ctx.user.info.id : undefined;
	return issuePortalTicket({ media, ...streaming, source, mediaPath, reader });
};

export const portalPull = (
	app: Application,
	{ ctx, request, resource }: Video,
	pointer: LfsPointer,
): PortalVideoPull => {
	const fp = app.wm.current().getFileProvider();
	const { owner: catalog, absolutePath } = resource;
	const extension = request.src.extension?.toLowerCase();
	return {
		...pointer,
		pull: () => resolveLfsObjectFile({ fp, catalog, absolutePath, ctx, rp: app.rp }),
		keepsGitCopy: !STREAMED_VIDEO_EXTENSIONS.includes(extension),
	};
};
