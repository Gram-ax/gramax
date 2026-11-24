import t from "@ext/localization/locale/translate";
import PlayerButton from "@ext/markdown/elements/video/render/components/player/PlayerButton";
import PlayerIcon from "@ext/markdown/elements/video/render/components/player/PlayerIcon";
import { isPaused, PLAYBACK_EVENTS, togglePlayback } from "@ext/markdown/elements/video/render/logic/player/mediaState";
import useMediaValue from "@ext/markdown/elements/video/render/logic/player/useMediaValue";
import { useVideoPlayer } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";

const VideoPlayButton = () => {
	const { video } = useVideoPlayer();
	const paused = useMediaValue(video, PLAYBACK_EVENTS, isPaused);

	return (
		<PlayerButton
			hotKey="Space"
			label={paused ? t("editor.video.play") : t("editor.video.player.pause")}
			onClick={() => togglePlayback(video)}
		>
			<PlayerIcon filled icon={paused ? "play" : "pause"} />
		</PlayerButton>
	);
};

export default VideoPlayButton;
