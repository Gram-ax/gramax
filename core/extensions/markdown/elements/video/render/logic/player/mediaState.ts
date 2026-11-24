import { bufferedEnd } from "@ext/markdown/elements/video/render/logic/player/playerTime";

export const PLAYBACK_EVENTS = [
	"play",
	"pause",
	"playing",
	"waiting",
	"canplay",
	"seeked",
	"ended",
	"emptied",
	"loadeddata",
] as const;
export const TIME_EVENTS = ["timeupdate", "seeking", "seeked", "loadedmetadata", "emptied"] as const;
export const DURATION_EVENTS = ["durationchange", "loadedmetadata", "emptied"] as const;
export const BUFFER_EVENTS = ["progress", "timeupdate", "seeked", "emptied"] as const;
export const VOLUME_EVENTS = ["volumechange"] as const;
export const RATE_EVENTS = ["ratechange", "loadedmetadata"] as const;

export const isPaused = (video: HTMLVideoElement) => video.paused;
export const isWaiting = (video: HTMLVideoElement) =>
	!video.paused && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA;
export const readCurrentTime = (video: HTMLVideoElement) => video.currentTime;
export const readDuration = (video: HTMLVideoElement) => video.duration;
export const readBufferedEnd = (video: HTMLVideoElement) => bufferedEnd(video.buffered, video.currentTime);
export const readAudibleVolume = (video: HTMLVideoElement) => (video.muted ? 0 : video.volume);
export const isMuted = (video: HTMLVideoElement) => video.muted;
export const readPlaybackRate = (video: HTMLVideoElement) => video.playbackRate;

export const togglePlayback = (video: HTMLVideoElement) => {
	if (!video.paused && !video.ended) return video.pause();
	video.play().catch(() => undefined);
};

export const setVolume = (video: HTMLVideoElement, volume: number) => {
	video.volume = volume;
	if (volume > 0 && video.muted) video.muted = false;
};

// iOS leaves the volume to the hardware buttons: a script's change does not stick.
export const canSetVolume = (): boolean => {
	const probe = document.createElement("video");
	probe.volume = 0.5;
	return probe.volume === 0.5;
};
