import { cn } from "@core-ui/utils/cn";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import type { VideoSize } from "@ext/markdown/elements/video/logic/videoSize";
import VideoPlayerOverlay from "@ext/markdown/elements/video/render/components/player/VideoPlayerOverlay";
import useVideoPlayerShell from "@ext/markdown/elements/video/render/logic/player/useVideoPlayerShell";
import { VideoPlayerContext } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";
import type { ReactEventHandler, VideoHTMLAttributes } from "react";

export interface VideoPlayerProps
	extends Pick<VideoHTMLAttributes<HTMLVideoElement>, "autoPlay" | "preload" | "crossOrigin"> {
	url: string;
	label: string;
	size: VideoSize | null;
	cover: string | null;
	takesFocus?: boolean;
	onError?: ReactEventHandler<HTMLVideoElement>;
	onLoadedMetadata?: ReactEventHandler<HTMLVideoElement>;
}

const VideoPlayer = (props: VideoPlayerProps) => {
	const {
		url,
		label,
		size,
		cover,
		autoPlay,
		preload = "auto",
		crossOrigin = "anonymous",
		takesFocus,
		onError,
		onLoadedMetadata,
	} = props;
	const shell = useVideoPlayerShell({ size, takesFocus, onLoadedMetadata });

	return (
		<BlockFrame asChild>
			<figure
				{...shell.rootProps}
				aria-label={label}
				className={cn(
					"group/player relative w-full overflow-hidden rounded-sm bg-black [container-type:inline-size]",
					"data-[fullscreen]:rounded-none",
					!shell.controlsShown && "cursor-none",
				)}
				data-media-player
			>
				<video
					{...shell.videoProps}
					aria-label={label}
					autoPlay={autoPlay}
					className="absolute inset-0 size-full object-contain focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white/70 group-data-[fullscreen]/player:focus-visible:outline-hidden"
					crossOrigin={crossOrigin}
					data-testid="player-video"
					disableRemotePlayback
					onError={onError}
					playsInline
					poster={cover ?? undefined}
					preload={preload}
					src={url}
					tabIndex={0}
				/>
				{shell.elements && (
					<VideoPlayerContext.Provider value={shell.elements}>
						<VideoPlayerOverlay controlsShown={shell.controlsShown} cover={cover} />
					</VideoPlayerContext.Provider>
				)}
			</figure>
		</BlockFrame>
	);
};

export default VideoPlayer;
