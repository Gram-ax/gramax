import { createContext, useContext } from "react";

export type ControlsHold = "pointer" | "focus" | "scrub" | "menu" | "volume";

export interface VideoPlayerElements {
	video: HTMLVideoElement;
	root: HTMLElement;
	fullscreen: boolean;
	/** Tooltips and menus go into the player while it is full screen: the rest of the page is not drawn then. */
	portal: HTMLElement | undefined;
	hold: (reason: ControlsHold, held: boolean) => void;
	focusPlayer: () => void;
}

export const VideoPlayerContext = createContext<VideoPlayerElements | null>(null);

export const useVideoPlayer = (): VideoPlayerElements => {
	const player = useContext(VideoPlayerContext);
	if (!player) throw new Error("A video player control is rendered outside VideoPlayer");
	return player;
};
