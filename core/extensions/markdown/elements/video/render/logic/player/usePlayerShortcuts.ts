import { toggleFullscreen } from "@ext/markdown/elements/video/render/logic/player/fullscreen";
import {
	readAudibleVolume,
	setVolume,
	togglePlayback,
} from "@ext/markdown/elements/video/render/logic/player/mediaState";
import {
	nextVolume,
	type PlayerShortcut,
	playerShortcut,
} from "@ext/markdown/elements/video/render/logic/player/playerShortcuts";
import { seekBy } from "@ext/markdown/elements/video/render/logic/player/playerTime";
import type { KeyboardEvent } from "react";

const applyShortcut = (shortcut: PlayerShortcut, video: HTMLVideoElement, root: HTMLElement) => {
	switch (shortcut.type) {
		case "toggle-play":
			return togglePlayback(video);
		case "seek":
			video.currentTime = seekBy(video.currentTime, shortcut.by, video.duration);
			return;
		case "volume":
			return setVolume(video, nextVolume(readAudibleVolume(video), shortcut.by));
		case "toggle-mute":
			video.muted = !video.muted;
			return;
		case "toggle-fullscreen":
			return toggleFullscreen(root, video);
	}
};

// A focused button takes Space itself; an open menu, which React bubbles here through its portal, takes every key.
const belongsToTarget = (event: KeyboardEvent<HTMLElement>, shortcut: PlayerShortcut): boolean => {
	const target = event.target;
	if (!(target instanceof Element) || !event.currentTarget.contains(target)) return true;
	if (target.closest('[role="menu"]')) return true;
	return shortcut.type === "toggle-play" && target.closest("button") !== null;
};

const usePlayerShortcuts = (video: HTMLVideoElement | null) => (event: KeyboardEvent<HTMLElement>) => {
	if (!video || event.defaultPrevented) return;
	const shortcut = playerShortcut(event);
	if (!shortcut || belongsToTarget(event, shortcut)) return;
	event.preventDefault();
	applyShortcut(shortcut, video, event.currentTarget);
};

export default usePlayerShortcuts;
