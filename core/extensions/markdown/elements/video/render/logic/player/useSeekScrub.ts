import { useVideoPlayer } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";
import { useEffect, useRef, useState } from "react";

const useSeekScrub = () => {
	const { video, hold } = useVideoPlayer();
	const [time, setTime] = useState<number | null>(null);
	const dragging = useRef(false);
	const pending = useRef<number | null>(null);
	const frame = useRef(0);

	const flush = () => {
		frame.current = 0;
		if (pending.current !== null) video.currentTime = pending.current;
		pending.current = null;
	};

	useEffect(() => () => cancelAnimationFrame(frame.current), []);

	return {
		time,
		begin: () => {
			dragging.current = true;
			hold("scrub", true);
		},
		move: (next: number) => {
			if (!dragging.current) {
				video.currentTime = next;
				return;
			}
			setTime(next);
			pending.current = next;
			if (!frame.current) frame.current = requestAnimationFrame(flush);
		},
		end: () => {
			if (!dragging.current) return;
			dragging.current = false;
			cancelAnimationFrame(frame.current);
			flush();
			setTime(null);
			hold("scrub", false);
		},
	};
};

export default useSeekScrub;
