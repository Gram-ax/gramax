import t from "@ext/localization/locale/translate";
import VideoControlBar from "@ext/markdown/elements/video/render/components/player/VideoControlBar";
import VideoPipPlaceholder from "@ext/markdown/elements/video/render/components/player/VideoPipPlaceholder";
import VideoPlayerCenter from "@ext/markdown/elements/video/render/components/player/VideoPlayerCenter";
import { exitPictureInPicture } from "@ext/markdown/elements/video/render/logic/player/pictureInPicture";
import useFrameSnapshot from "@ext/markdown/elements/video/render/logic/player/useFrameSnapshot";
import usePictureInPicture from "@ext/markdown/elements/video/render/logic/player/usePictureInPicture";
import { useVideoPlayer } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";

interface VideoPlayerOverlayProps {
	cover: string | null;
	controlsShown: boolean;
}

const VideoPlayerOverlay = ({ cover, controlsShown }: VideoPlayerOverlayProps) => {
	const { video, focusPlayer } = useVideoPlayer();
	const pictureInPicture = usePictureInPicture(video);
	const snapshot = useFrameSnapshot(video, pictureInPicture && !cover);

	return (
		<>
			{pictureInPicture ? (
				<VideoPipPlaceholder
					background={cover ?? snapshot}
					onReturn={() => {
						exitPictureInPicture();
						focusPlayer();
					}}
				/>
			) : (
				<>
					<VideoPlayerCenter />
					<VideoControlBar shown={controlsShown} />
				</>
			)}
			<span aria-live="polite" className="sr-only">
				{pictureInPicture ? t("editor.video.player.pip-active") : ""}
			</span>
		</>
	);
};

export default VideoPlayerOverlay;
