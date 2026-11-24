import { useVideoPlayer } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";
import { useEffect, useState } from "react";

// Native events: React counts a menu portaled out of the bar as inside it and never reports the pointer leaving.
const useBarHolds = () => {
	const { hold } = useVideoPlayer();
	const [bar, setBar] = useState<HTMLElement | null>(null);

	useEffect(() => {
		if (!bar) return;
		const controller = new AbortController();
		const options = { signal: controller.signal };
		const holdPointer = (held: boolean) => (event: PointerEvent) => {
			if (event.pointerType === "mouse") hold("pointer", held);
		};
		bar.addEventListener("pointerenter", holdPointer(true), options);
		bar.addEventListener("pointerleave", holdPointer(false), options);
		bar.addEventListener(
			"focusin",
			(event) => hold("focus", event.target instanceof Element && event.target.matches(":focus-visible")),
			options,
		);
		bar.addEventListener(
			"focusout",
			(event) => {
				if (!(event.relatedTarget instanceof Node && bar.contains(event.relatedTarget))) hold("focus", false);
			},
			options,
		);
		return () => {
			controller.abort();
			hold("pointer", false);
			hold("focus", false);
		};
	}, [bar, hold]);

	return setBar;
};

export default useBarHolds;
