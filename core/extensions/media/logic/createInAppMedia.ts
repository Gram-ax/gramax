import type { LfsObjectFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { Level, traced } from "@ext/loggers/opentelemetry";
import { LocalLfsObjects, type ReadFileRange } from "@ext/media/logic/LocalLfsObjects";
import { LOCAL_FILE_ROUTE, type LocalVideoFile, LocalVideoFiles } from "@ext/media/logic/LocalVideoFiles";
import tracedPreparation from "@ext/media/logic/tracedPreparation";
import { ticketSource, type VideoSource } from "@ext/media/model/VideoSource";
import {
	createMediaStream,
	type Fetch,
	type LfsRemote,
	type MediaLog,
	type MediaObject,
	readMediaStreamConfig,
} from "@ext/media/stream";

export interface InAppMediaPlatform {
	// Not bound by CORS, and leaves redirects to the module: an LFS `Authorization` must not follow one.
	fetch: Fetch;
	readFileRange: ReadFileRange;
	urlOf(path: string): string;
	serve(handle: (request: Request) => Promise<Response>): Promise<void>;
	log: MediaLog;
}

export interface InAppMedia {
	stream(
		remote: LfsRemote,
		object: MediaObject,
		localFile: () => Promise<LfsObjectFile | null>,
	): Promise<VideoSource>;
	file(file: LocalVideoFile): VideoSource;
}

const WINDOW_CACHE_BYTES = 64 * 1024 * 1024;

export const createInAppMedia = async (platform: InAppMediaPlatform): Promise<InAppMedia> => {
	const objects = new LocalLfsObjects(platform.readFileRange);
	const config = { ...readMediaStreamConfig(() => undefined), windowCacheBytes: WINDOW_CACHE_BYTES };
	const media = await createMediaStream({
		host: {},
		config,
		store: objects,
		fetch: platform.fetch,
		log: platform.log,
		detached: tracedPreparation,
	});

	const files = new LocalVideoFiles(platform.readFileRange, config.windowBytes);

	await platform.serve((request) =>
		traced("media-request", { level: Level.Internal, omitArgs: true, omitResult: true }, () => {
			const path = new URL(request.url).pathname.slice(1);
			return path.startsWith(LOCAL_FILE_ROUTE) ? files.handle(request, path) : media.handle(request, path, null);
		}),
	);

	return {
		async stream(remote, object, localFile) {
			objects.locate(object.oid, localFile);
			const issued = await media.issue({ remote }, object);
			if (issued.kind === "refused") return { kind: "download" };
			// Unless the host is known to answer Range, any request for the object may have git pull it whole.
			const prepareOnPlay = issued.hostMode !== "range" && !(await objects.get(object.oid));
			return ticketSource(platform.urlOf(`v/${issued.ticket}`), issued.expiresAt, prepareOnPlay);
		},

		file(file) {
			return { kind: "file", url: platform.urlOf(files.route(file)) };
		},
	};
};
