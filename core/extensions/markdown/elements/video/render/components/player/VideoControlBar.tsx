import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { PLAYER_MATERIAL, PLAYER_MOTION } from "@ext/markdown/elements/video/render/components/player/playerMaterial";
import VideoFullscreenButton from "@ext/markdown/elements/video/render/components/player/VideoFullscreenButton";
import VideoPlayButton from "@ext/markdown/elements/video/render/components/player/VideoPlayButton";
import VideoSeekBar from "@ext/markdown/elements/video/render/components/player/VideoSeekBar";
import VideoSpeedMenu from "@ext/markdown/elements/video/render/components/player/VideoSpeedMenu";
import VideoVolumeControl from "@ext/markdown/elements/video/render/components/player/VideoVolumeControl";
import useBarHolds from "@ext/markdown/elements/video/render/logic/player/useBarHolds";
import { GlassToolbar } from "@ui-kit/GlassToolbar";

const VideoControlBar = ({ shown }: { shown: boolean }) => {
	const barRef = useBarHolds();

	return (
		<GlassToolbar
			aria-label={t("editor.video.player.controls")}
			className={cn(
				"dark absolute inset-x-0 bottom-2 mx-auto h-8 w-[min(100%_-_1rem,36rem)] min-w-0 origin-bottom gap-0.5",
				"overflow-visible p-0.5",
				"group-data-[fullscreen]/player:bottom-6 group-data-[fullscreen]/player:w-[min(100%_-_3rem,48rem)]",
				PLAYER_MATERIAL,
				"transition-[transform,opacity]",
				PLAYER_MOTION,
				shown ? "scale-100 opacity-100" : "pointer-events-none scale-[0.98] opacity-0",
			)}
			data-player-controls
			ref={barRef}
		>
			<VideoPlayButton />
			<VideoSeekBar />
			<VideoVolumeControl />
			<VideoSpeedMenu />
			<VideoFullscreenButton />
		</GlassToolbar>
	);
};

export default VideoControlBar;
