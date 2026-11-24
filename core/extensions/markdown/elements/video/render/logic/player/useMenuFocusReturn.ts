import { useVideoPlayer } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";
import { useRef } from "react";

// Back to the player, not to the trigger, where Space and ↓ would open the menu again; Radix leaves the focus where a
// press outside a non-modal menu put it, so a press outside the player keeps it there.
const useMenuFocusReturn = () => {
	const { root, focusPlayer } = useVideoPlayer();
	const pressedOutside = useRef<EventTarget | null>(null);

	return {
		onInteractOutside: (event: Event) => {
			pressedOutside.current = event.target;
		},
		onCloseAutoFocus: (event: Event) => {
			event.preventDefault();
			const target = pressedOutside.current;
			pressedOutside.current = null;
			if (!(target instanceof Node) || root.contains(target)) focusPlayer();
		},
	};
};

export default useMenuFocusReturn;
