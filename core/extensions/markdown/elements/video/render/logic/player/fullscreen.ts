// iOS on an iPhone has no element full screen; only the video itself goes full screen, in the system player.
type IosVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

const enterIosFullscreen = (video: HTMLVideoElement) => (video as IosVideo).webkitEnterFullscreen;

export const canGoFullscreen = (video: HTMLVideoElement): boolean =>
	document.fullscreenEnabled || typeof enterIosFullscreen(video) === "function";

export const subscribeFullscreen = (notify: () => void) => {
	document.addEventListener("fullscreenchange", notify);
	return () => document.removeEventListener("fullscreenchange", notify);
};

export const toggleFullscreen = (root: HTMLElement, video: HTMLVideoElement) => {
	if (document.fullscreenElement === root) return void document.exitFullscreen().catch(() => undefined);
	if (document.fullscreenEnabled) return void root.requestFullscreen().catch(() => undefined);
	(video as IosVideo).webkitEnterFullscreen?.();
};
