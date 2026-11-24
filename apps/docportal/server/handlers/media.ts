import { Level, traced } from "@ext/loggers/opentelemetry";
import { MEDIA_ROUTE } from "@ext/media/stream";
import type ServerContext from "../types/ServerContext";

const PREFIX = `${MEDIA_ROUTE}/`;

export const isMediaRequest = (path: URL) => path.pathname.startsWith(PREFIX);

const media = async ({ path, req, app }: ServerContext) => {
	if (!isMediaRequest(path)) return;
	const stream = app.portalMedia;
	if (!stream) return new Response("Not Found", { status: 404 });
	return traced("media-request", { level: Level.Internal, omitArgs: true, omitResult: true }, () =>
		stream.handle(req.bunReq, path.pathname.slice(PREFIX.length), req.remoteAddress),
	);
};

export default media;
