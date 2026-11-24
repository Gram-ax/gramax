import t from "@ext/localization/locale/translate";
import PlayerButton from "@ext/markdown/elements/video/render/components/player/PlayerButton";
import PlayerIcon from "@ext/markdown/elements/video/render/components/player/PlayerIcon";
import { canGoFullscreen, toggleFullscreen } from "@ext/markdown/elements/video/render/logic/player/fullscreen";
import { useVideoPlayer } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";

const VideoFullscreenButton = () => {
	const { video, root, fullscreen } = useVideoPlayer();
	if (!canGoFullscreen(video)) return null;

	return (
		<PlayerButton
			hotKey="F"
			label={fullscreen ? t("editor.video.player.fullscreen-exit") : t("editor.video.player.fullscreen-enter")}
			onClick={() => toggleFullscreen(root, video)}
		>
			<PlayerIcon icon={fullscreen ? "minimize-2" : "maximize-2"} />
		</PlayerButton>
	);
};

export default VideoFullscreenButton;
