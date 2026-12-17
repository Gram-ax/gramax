import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import useChatStore from "@ext/agent/components/store/ChatStore";
import { fetchStoredAttachment } from "@ext/agent/components/utils/fetchStoredAttachment";
import type { ChatAttachment } from "@ext/agent/core/attachmentStore";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

// WebKit grants playback permission per element. Start a silent PCM clip from the click, then reuse the element.
const SILENT_AUDIO =
	"data:audio/wav;base64,UklGRkQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YSAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

type Playback = {
	audio: HTMLAudioElement;
	recordingUrl: string | null;
	pending: AbortController | null;
	cancel: () => void;
	dispose: () => void;
};

let requestedPlayback: Playback | null = null;

export const useVoicePlayback = ({ storagePath, mime }: Pick<ChatAttachment, "storagePath" | "mime">) => {
	const sessionId = useChatStore((s) => s.activeSessionId);
	const getApiUrlCreator = useGetApiUrlCreator();
	const playbackRef = useRef<Playback | null>(null);
	const [playing, setPlaying] = useState(false);
	const [currentTime, setCurrentTime] = useState(0);
	const [loading, setLoading] = useState(false);
	const [ready, setReady] = useState(false);
	const [failed, setFailed] = useState(false);

	const createPlayback = useCallback((): Playback => {
		const audio = new Audio(SILENT_AUDIO);
		let frameId = 0;
		const playback: Playback = {
			audio,
			recordingUrl: null,
			pending: null,
			cancel: () => {
				playback.pending?.abort();
				playback.pending = null;
				if (playbackRef.current === playback) setLoading(false);
				audio.pause();
			},
			dispose: () => {
				cancelAnimationFrame(frameId);
				audio.onplaying = null;
				audio.onpause = null;
				audio.onended = null;
				if (requestedPlayback === playback) requestedPlayback = null;
				playback.cancel();
				audio.removeAttribute("src");
				audio.load();
				if (playback.recordingUrl) URL.revokeObjectURL(playback.recordingUrl);
			},
		};

		const tick = () => {
			setCurrentTime(audio.currentTime);
			frameId = requestAnimationFrame(tick);
		};
		audio.onplaying = () => {
			if (requestedPlayback !== playback) {
				audio.pause();
				return;
			}
			if (!playback.recordingUrl) return;
			setPlaying(true);
			cancelAnimationFrame(frameId);
			frameId = requestAnimationFrame(tick);
		};
		audio.onpause = () => {
			cancelAnimationFrame(frameId);
			setPlaying(false);
			if (playback.recordingUrl) setCurrentTime(audio.currentTime);
		};
		audio.onended = () => {
			if (!playback.recordingUrl) return;
			audio.currentTime = 0;
			setCurrentTime(0);
		};
		return playback;
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: Release the previous recording when the attachment or session changes.
	useLayoutEffect(() => {
		setPlaying(false);
		setCurrentTime(0);
		setLoading(false);
		setReady(false);
		setFailed(false);
		return () => {
			const playback = playbackRef.current;
			playbackRef.current = null;
			playback?.dispose();
		};
	}, [sessionId, storagePath, mime]);

	const toggle = useCallback(async () => {
		if (!sessionId) return;
		playbackRef.current ??= createPlayback();
		const playback = playbackRef.current;
		const { audio } = playback;
		if (playback.pending) return;
		if (playback.recordingUrl && !audio.paused) {
			audio.pause();
			return;
		}

		const previous = requestedPlayback;
		requestedPlayback = playback;
		if (previous !== playback) previous?.cancel();
		const controller = new AbortController();
		const { signal } = controller;
		playback.pending = controller;
		setLoading(true);
		setFailed(false);
		try {
			if (!playback.recordingUrl) {
				const [, blob] = await Promise.all([
					audio.play(),
					fetchStoredAttachment(getApiUrlCreator(), sessionId, { storagePath, mime }, signal),
				]);
				if (signal.aborted) return;
				if (!blob) {
					setFailed(true);
					return;
				}
				playback.recordingUrl = URL.createObjectURL(blob);
				audio.src = playback.recordingUrl;
				setReady(true);
			}
			await audio.play();
		} catch {
			if (!signal.aborted) setFailed(true);
		} finally {
			if (playback.pending === controller) {
				playback.pending = null;
				setLoading(false);
			}
		}
	}, [createPlayback, getApiUrlCreator, mime, sessionId, storagePath]);

	const seek = useCallback((seconds: number) => {
		const playback = playbackRef.current;
		if (!playback?.recordingUrl) return;
		playback.audio.currentTime = seconds;
		setCurrentTime(seconds);
	}, []);

	return { playing, currentTime, toggle, seek, ready, loading, failed };
};
