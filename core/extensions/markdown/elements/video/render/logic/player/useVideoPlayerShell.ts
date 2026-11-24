import { type VideoSize, videoBoxAspectRatio } from "@ext/markdown/elements/video/logic/videoSize";
import { subscribeFullscreen } from "@ext/markdown/elements/video/render/logic/player/fullscreen";
import isInsidePlayerControls from "@ext/markdown/elements/video/render/logic/player/isInsidePlayerControls";
import { isPaused, PLAYBACK_EVENTS } from "@ext/markdown/elements/video/render/logic/player/mediaState";
import useControlsVisibility from "@ext/markdown/elements/video/render/logic/player/useControlsVisibility";
import useMediaValue from "@ext/markdown/elements/video/render/logic/player/useMediaValue";
import usePictureClicks from "@ext/markdown/elements/video/render/logic/player/usePictureClicks";
import usePlayerShortcuts from "@ext/markdown/elements/video/render/logic/player/usePlayerShortcuts";
import type { VideoPlayerElements } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";
import {
	type KeyboardEvent,
	type PointerEvent,
	type ReactEventHandler,
	type SyntheticEvent,
	useCallback,
	useEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";

interface VideoPlayerShellOptions {
	size: VideoSize | null;
	takesFocus?: boolean;
	onLoadedMetadata?: ReactEventHandler<HTMLVideoElement>;
}

const useFullscreenOf = (root: HTMLElement | null) =>
	useSyncExternalStore(
		subscribeFullscreen,
		() => root !== null && document.fullscreenElement === root,
		() => false,
	);

const useMetadataSize = (onLoadedMetadata: ReactEventHandler<HTMLVideoElement> | undefined) => {
	const [metaSize, setMetaSize] = useState<VideoSize | null>(null);
	const loadedMetadata = (event: SyntheticEvent<HTMLVideoElement>) => {
		const { videoWidth: width, videoHeight: height } = event.currentTarget;
		if (width && height) setMetaSize({ width, height });
		onLoadedMetadata?.(event);
	};
	return { metaSize, loadedMetadata };
};

// The controls and the popovers portaled out of the player, whose presses React still brings here, are not it.
const isOnPicture = (target: EventTarget, root: HTMLElement): boolean =>
	target instanceof Node && root.contains(target) && !isInsidePlayerControls(target);

const useVideoPlayerShell = ({ size, takesFocus, onLoadedMetadata }: VideoPlayerShellOptions) => {
	const [video, setVideo] = useState<HTMLVideoElement | null>(null);
	const [root, setRoot] = useState<HTMLElement | null>(null);
	const paused = useMediaValue(video, PLAYBACK_EVENTS, isPaused);
	const { metaSize, loadedMetadata } = useMetadataSize(onLoadedMetadata);
	const fullscreen = useFullscreenOf(root);
	const controls = useControlsVisibility(paused === false);
	const runShortcut = usePlayerShortcuts(video);
	const clicks = usePictureClicks({ video, root, toggleBar: controls.toggle });

	const focusPlayer = useCallback(() => video?.focus({ preventScroll: true }), [video]);

	useEffect(() => {
		// The Play button that had the focus is gone: the focus would fall to the page.
		if (takesFocus && document.activeElement === document.body) focusPlayer();
	}, [takesFocus, focusPlayer]);

	const elements = useMemo<VideoPlayerElements | null>(
		() =>
			video && root
				? { video, root, fullscreen, portal: fullscreen ? root : undefined, hold: controls.hold, focusPlayer }
				: null,
		[video, root, fullscreen, controls.hold, focusPlayer],
	);

	return {
		elements,
		controlsShown: controls.shown,
		rootProps: {
			ref: setRoot,
			"data-fullscreen": fullscreen || undefined,
			style: { aspectRatio: videoBoxAspectRatio(size ?? metaSize) },
			...controls.activity,
			onPointerDown: (event: PointerEvent<HTMLElement>) => {
				clicks.pressedBy.current = event.pointerType;
				if (event.pointerType !== "touch" || event.target !== video) controls.wake();
				if (root && isOnPicture(event.target, root) && !root.contains(document.activeElement)) focusPlayer();
			},
			onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
				controls.wake();
				runShortcut(event);
			},
		},
		videoProps: {
			ref: setVideo,
			onLoadedMetadata: loadedMetadata,
			onClick: clicks.onClick,
			onDoubleClick: clicks.onDoubleClick,
		},
	};
};

export default useVideoPlayerShell;
