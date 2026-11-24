import { join } from "node:path";
import { getConfig } from "@app/config/AppConfig";
import { env } from "@app/resolveModule/env";
import { setEagerLfsPullSkippedExtensions } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import type Logger from "@ext/loggers/Logger";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { STREAMED_VIDEO_EXTENSIONS } from "@ext/markdown/elements/video/logic/videoFormats";
import { PortalVideoFiles } from "@ext/media/logic/PortalVideoFiles";
import tracedPreparation from "@ext/media/logic/tracedPreparation";
import {
	createMediaStream,
	isMediaFailure,
	type MediaLog,
	type MediaStream,
	readMediaStreamConfig,
} from "@ext/media/stream";
import { createConfiguredObjectStore } from "@ext/media/stream/node/fsObjectStore";

export interface PortalMedia {
	stream: MediaStream;
	/** Absent when the portal could not open its object store. */
	files?: PortalVideoFiles;
}

// Outside every catalog, as the workspace's other derived files; smaller than a store someone sized: it is on the
// catalogs' volume without anyone having asked for it.
const DEFAULT_CACHE_DIR = ".workspace/media-cache";
const DEFAULT_CACHE_MAX_BYTES = 2048 * 1024 * 1024;

// A value the module cannot read stops the portal's boot: a portal without it would serve videos the editor's way.
const createPortalMedia = async (logger: Logger): Promise<PortalMedia> => {
	const config = readMediaStreamConfig((name) => env(name) || undefined);
	// A portal streams these videos straight from the git hosting and keeps no copies of them in its catalogs.
	await setEagerLfsPullSkippedExtensions(STREAMED_VIDEO_EXTENSIONS);

	const log: MediaLog = (event, attrs) => {
		if (isMediaFailure(event)) logger.logWarning(`media ${event}: ${JSON.stringify(attrs)}`);
		else addEvent(event, Level.Internal, attrs);
	};
	const cacheDir = config.cacheDir ?? join(getConfig().paths.root.value, DEFAULT_CACHE_DIR);
	const isSized = !!config.cacheDir || !!env("MEDIA_CACHE_MAX_MB");
	const cacheMaxBytes = isSized ? config.cacheMaxBytes : DEFAULT_CACHE_MAX_BYTES;
	const store = await createConfiguredObjectStore({ cacheDir, cacheMaxBytes }, (error) =>
		log("cache-failed", { code: "no_cache_dir", error: String(error) }),
	);
	const files = store
		? new PortalVideoFiles(store, {
				maxBytes: cacheMaxBytes,
				maxDownloads: config.maxDownloads,
				log,
				detached: tracedPreparation,
			})
		: undefined;
	const host = { wholeReadFallback: false };
	const stream = await createMediaStream({ host, config, store, log, detached: tracedPreparation });
	return { stream, files };
};

export default createPortalMedia;
