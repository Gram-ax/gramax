import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { PLAYER_MOTION } from "@ext/markdown/elements/video/render/components/player/playerMaterial";
import VideoPlayCircle from "@ext/markdown/elements/video/render/components/VideoPlayCircle";
import {
	isPaused,
	isWaiting,
	PLAYBACK_EVENTS,
	togglePlayback,
} from "@ext/markdown/elements/video/render/logic/player/mediaState";
import useMediaValue from "@ext/markdown/elements/video/render/logic/player/useMediaValue";
import { useVideoPlayer } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";

const VideoPlayerCenter = () => {
	const { video, focusPlayer } = useVideoPlayer();
	const paused = useMediaValue(video, PLAYBACK_EVENTS, isPaused);
	const waiting = useMediaValue(video, PLAYBACK_EVENTS, isWaiting);
	if (!paused && !waiting) return null;

	const play = () => {
		togglePlayback(video);
		focusPlayer();
	};

	return (
		<div className="pointer-events-none absolute inset-0 grid place-items-center">
			<div className={cn("pointer-events-auto animate-in fade-in-0 zoom-in-95", PLAYER_MOTION)}>
				<VideoPlayCircle onPlay={play} overVideo preparing={waiting ? t("editor.video.preparing") : null} />
			</div>
		</div>
	);
};

export default VideoPlayerCenter;
