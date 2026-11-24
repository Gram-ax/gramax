import type { VideoSource } from "@ext/media/model/VideoSource";

type LinkSource = Extract<VideoSource, { kind: "ticket" | "file" }>;

const REFRESH_MARGIN_MS = 2 * 60 * 1000;

const links = new Map<string, LinkSource>();

const isFresh = (source: LinkSource) => source.kind === "file" || source.expiresAt - REFRESH_MARGIN_MS > Date.now();

export const getCachedVideoSource = (key: string): LinkSource | null => {
	const source = links.get(key);
	if (source && isFresh(source)) return source;
	links.delete(key);
	return null;
};

// A source left for the reader's play is asked again: once played, its object is on disk and shows a frame.
export const cacheVideoSource = (key: string, source: VideoSource) => {
	if (source.kind === "file" || (source.kind === "ticket" && !source.prepareOnPlay)) links.set(key, source);
};

export const forgetVideoSource = (key: string) => {
	links.delete(key);
};
