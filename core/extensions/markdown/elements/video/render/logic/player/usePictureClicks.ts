import { toggleFullscreen } from "@ext/markdown/elements/video/render/logic/player/fullscreen";
import { togglePlayback } from "@ext/markdown/elements/video/render/logic/player/mediaState";
import { type MouseEvent, useEffect, useRef } from "react";

const DOUBLE_CLICK_MS = 200;

interface PictureClicksOptions {
	video: HTMLVideoElement | null;
	root: HTMLElement | null;
	toggleBar: () => void;
}

const usePictureClicks = ({ video, root, toggleBar }: PictureClicksOptions) => {
	const pressedBy = useRef("mouse");
	const pendingClick = useRef<ReturnType<typeof setTimeout>>(null);

	const cancelPendingClick = () => {
		if (pendingClick.current) clearTimeout(pendingClick.current);
		pendingClick.current = null;
	};

	useEffect(
		() => () => {
			if (pendingClick.current) clearTimeout(pendingClick.current);
		},
		[],
	);

	return {
		pressedBy,
		onClick: (event: MouseEvent<HTMLVideoElement>) => {
			if (pressedBy.current === "touch") return toggleBar();
			if (event.detail > 1 || !video) return;
			cancelPendingClick();
			const pausedOnClick = video.paused;
			// A Space or the bar's Play during the wait has already done what the click asked for.
			pendingClick.current = setTimeout(() => {
				if (video.paused === pausedOnClick) togglePlayback(video);
			}, DOUBLE_CLICK_MS);
		},
		onDoubleClick: () => {
			cancelPendingClick();
			if (pressedBy.current !== "touch" && root && video) toggleFullscreen(root, video);
		},
	};
};

export default usePictureClicks;
