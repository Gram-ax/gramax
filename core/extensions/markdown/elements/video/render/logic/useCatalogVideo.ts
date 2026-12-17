import { WidgetResourceUnavailableError } from "@core-ui/ContextServices/ResourceService/errors";
import {
	type ResourceVideoStream,
	useResourceStore,
} from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import useCatalogVideoRequests from "@ext/markdown/elements/video/render/logic/useCatalogVideoRequests";
import videoLinkAnswers from "@ext/markdown/elements/video/render/logic/videoLinkAnswers";
import { forgetVideoSource } from "@ext/markdown/elements/video/render/logic/videoSourceCache";
import waitForVideoStream from "@ext/markdown/elements/video/render/logic/waitForVideoStream";
import type { VideoSource } from "@ext/media/model/VideoSource";
import { type SyntheticEvent, useCallback, useEffect, useRef, useState } from "react";

export type CatalogVideoState =
	| { status: "resolving" }
	| { status: "idle"; source: VideoSource; stream?: ResourceVideoStream }
	| { status: "preparing" }
	| { status: "preparing-stream"; url: string; statusUrl: string; progress?: number }
	| { status: "ready"; src: string; autoPlay: boolean; stream?: ResourceVideoStream }
	| { status: "checking"; src: string; stream?: ResourceVideoStream; unplayable?: boolean }
	| { status: "denied" }
	| { status: "missing" }
	| { status: "unavailable"; retryInHomeStatus?: boolean; stream?: ResourceVideoStream }
	| { status: "unsupported" }
	| { status: "failed" };

const RENEWAL_COOLDOWN_MS = 60 * 1000;

const isRenewedLately = (renewedAt: number) => Date.now() - renewedAt < RENEWAL_COOLDOWN_MS;

// Starting past zero makes WebKit paint the first frame too; the fragment never reaches the server.
export const withPreviewFrame = (url: string): string => `${url}#t=0.1`;

// A seek hides the cover: a video that has one shows it, not the first frame.
const playerOf = (
	url: string,
	autoPlay: boolean,
	firstFrame: boolean,
	stream?: ResourceVideoStream,
): CatalogVideoState => ({
	status: "ready",
	src: autoPlay || !firstFrame ? url : withPreviewFrame(url),
	autoPlay,
	...(stream && { stream }),
});

const stateOfSource = (
	source: VideoSource,
	wantsPlayback: boolean,
	firstFrame: boolean,
	stream?: ResourceVideoStream,
): CatalogVideoState => {
	if (stream && !wantsPlayback) return { status: "idle", source, stream };
	if (source.kind === "ticket") {
		if (source.prepareOnPlay && !wantsPlayback) return { status: "idle", source };
		return { status: "preparing-stream", url: source.url, statusUrl: source.statusUrl };
	}
	if (source.kind === "file") return playerOf(source.url, wantsPlayback, firstFrame, stream);
	if (source.kind === "download") return wantsPlayback ? { status: "preparing" } : { status: "idle", source };
	return { status: source.kind };
};

const useObjectUrl = () => {
	const current = useRef<string>(null);
	const revoke = useCallback(() => {
		if (current.current) URL.revokeObjectURL(current.current);
		current.current = null;
	}, []);
	const create = useCallback(
		(blob: Blob) => {
			revoke();
			current.current = URL.createObjectURL(blob);
			return current.current;
		},
		[revoke],
	);
	useEffect(() => revoke, [revoke]);
	const isOwn = useCallback((url: string) => !!current.current && url.startsWith(current.current), []);
	return { create, isOwn };
};

const useCatalogVideo = (path: string, hasCover: boolean) => {
	const requests = useCatalogVideoRequests(path);
	const hasAttachment = useResourceStore((state) => Boolean(state.data?.[path]));
	const { create: createObjectUrl, isOwn: isOwnObjectUrl } = useObjectUrl();
	const [state, setState] = useState<CatalogVideoState>({ status: "resolving" });
	const [generation, setGeneration] = useState(0);
	const wantsPlayback = useRef(false);
	const resumeAt = useRef<number>(null);
	const renewedAt = useRef(0);
	const linkFromCache = useRef(false);
	const firstFrame = !hasCover;

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new generation re-resolves the same request
	useEffect(() => {
		const added = requests.addedFile();
		if (added) {
			linkFromCache.current = false;
			setState(playerOf(createObjectUrl(added), wantsPlayback.current, firstFrame));
			return;
		}
		const controller = new AbortController();
		setState({ status: "resolving" });
		void requests
			.getUrl(controller.signal)
			.catch(() => ({ source: { kind: "unavailable" }, fromCache: false, stream: undefined }) as const)
			.then(({ source, fromCache, stream }) => {
				if (controller.signal.aborted) return;
				linkFromCache.current = fromCache;
				setState(stateOfSource(source, wantsPlayback.current, firstFrame, stream));
			});
		return () => controller.abort();
	}, [requests, generation, createObjectUrl, firstFrame]);

	const renewLink = useCallback(() => {
		renewedAt.current = Date.now();
		forgetVideoSource(requests.key);
		setGeneration((value) => value + 1);
	}, [requests.key]);

	const unavailableStream = state.status === "unavailable" ? state.stream : undefined;
	useEffect(() => {
		if (!unavailableStream) return;
		const controller = new AbortController();
		unavailableStream.setRetry(async () => {
			const status = await unavailableStream.check(controller.signal);
			if (controller.signal.aborted || status === "unavailable") return;
			setState(
				status === "available"
					? playerOf(unavailableStream.url, wantsPlayback.current, firstFrame, unavailableStream)
					: { status },
			);
		});
		return () => {
			controller.abort();
			unavailableStream.setRetry();
		};
	}, [unavailableStream, firstFrame]);

	const retryDownload = state.status === "unavailable" && state.retryInHomeStatus && !state.stream;
	useEffect(() => {
		if (retryDownload && hasAttachment) setState({ status: "preparing" });
	}, [retryDownload, hasAttachment]);

	const isPreparing = state.status === "preparing";
	useEffect(() => {
		if (!isPreparing) return;
		const controller = new AbortController();
		void requests
			.download(controller.signal)
			.then((blob) => {
				if (!controller.signal.aborted)
					setState(playerOf(createObjectUrl(blob), wantsPlayback.current, firstFrame));
			})
			.catch((error: unknown) => {
				if (!controller.signal.aborted)
					setState(
						error instanceof WidgetResourceUnavailableError
							? { status: "unavailable", retryInHomeStatus: true }
							: { status: "unavailable" },
					);
			});
		return () => controller.abort();
	}, [isPreparing, requests, createObjectUrl, firstFrame]);

	const streamUrl = state.status === "preparing-stream" ? state.url : null;
	const streamStatusUrl = state.status === "preparing-stream" ? state.statusUrl : null;
	useEffect(() => {
		if (!streamUrl || !streamStatusUrl) return;
		const controller = new AbortController();
		const onProgress = (progress: number) =>
			setState((current) => (current.status === "preparing-stream" ? { ...current, progress } : current));
		void waitForVideoStream(streamStatusUrl, controller.signal, onProgress)
			.then((result) => {
				if (controller.signal.aborted) return;
				if (result === "expired") {
					if (isRenewedLately(renewedAt.current)) setState({ status: "unavailable" });
					else renewLink();
					return;
				}
				if (result === "download") {
					forgetVideoSource(requests.key);
					setState(stateOfSource({ kind: "download" }, wantsPlayback.current, firstFrame));
					return;
				}
				setState(
					result === "ready" ? playerOf(streamUrl, wantsPlayback.current, firstFrame) : { status: result },
				);
			})
			.catch(() => undefined);
		return () => controller.abort();
	}, [streamUrl, streamStatusUrl, requests.key, renewLink, firstFrame]);

	const streamOnPlay = state.status === "idle" && Boolean(state.stream);
	const play = useCallback(() => {
		wantsPlayback.current = true;
		if (streamOnPlay) {
			// A widget can have a local replacement for this path since the user opened the page.
			setGeneration((value) => value + 1);
			return;
		}
		setState((current) => (current.status === "idle" ? stateOfSource(current.source, true, firstFrame) : current));
	}, [firstFrame, streamOnPlay]);

	const retry = useCallback(() => {
		wantsPlayback.current = true;
		renewedAt.current = 0;
		forgetVideoSource(requests.key);
		setGeneration((value) => value + 1);
	}, [requests.key]);

	const failedVideo = state.status === "checking" ? state : null;
	useEffect(() => {
		if (!failedVideo) return;
		const controller = new AbortController();
		const { stream, src, unplayable } = failedVideo;
		if (stream) {
			void stream.check(controller.signal).then((status) => {
				if (controller.signal.aborted) return;
				if (status === "denied" || status === "missing") setState({ status });
				else if (status === "available" && unplayable) setState({ status: "unsupported" });
				else setState({ status: "unavailable", retryInHomeStatus: true, stream });
			});
		} else {
			void videoLinkAnswers(src, controller.signal).then((answers) => {
				if (!controller.signal.aborted) setState({ status: answers ? "unsupported" : "unavailable" });
			});
		}
		return () => controller.abort();
	}, [failedVideo]);

	const playingStream = state.status === "ready" ? state.stream : undefined;

	const onError = useCallback(
		(event: SyntheticEvent<HTMLVideoElement>) => {
			const video = event.currentTarget;
			resumeAt.current = video.currentTime;
			wantsPlayback.current = !video.paused;
			// A link the server refused ends in this code too, so the format is blamed only once the link answers.
			const unplayable = video.error?.code === video.error?.MEDIA_ERR_SRC_NOT_SUPPORTED;
			if (playingStream) {
				setState({ status: "checking", src: video.currentSrc, stream: playingStream, unplayable });
				return;
			}
			if (isOwnObjectUrl(video.currentSrc)) {
				setState({ status: unplayable ? "unsupported" : "failed" });
				return;
			}
			const renewedLately = isRenewedLately(renewedAt.current);
			if (unplayable && (renewedLately || !linkFromCache.current)) {
				setState({ status: "checking", src: video.currentSrc });
				return;
			}
			if (renewedLately) {
				setState({ status: "failed" });
				return;
			}
			renewLink();
		},
		[renewLink, isOwnObjectUrl, playingStream],
	);

	const onLoadedMetadata = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
		const time = resumeAt.current;
		resumeAt.current = null;
		if (time) event.currentTarget.currentTime = time;
	}, []);

	return { state, play, retry, onError, onLoadedMetadata };
};

export default useCatalogVideo;
