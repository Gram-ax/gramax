import Skeleton from "@components/Atoms/ImageSkeleton";
import Path from "@core/FileProvider/Path/Path";
import t from "@ext/localization/locale/translate";
import { type VideoSize, videoBoxAspectRatio } from "@ext/markdown/elements/video/logic/videoSize";
import useCatalogVideo from "@ext/markdown/elements/video/render/logic/useCatalogVideo";
import useLoadedVideoSize, { type OnVideoSize } from "@ext/markdown/elements/video/render/logic/useLoadedVideoSize";
import type { SyntheticEvent } from "react";
import CatalogVideoStatus, { VideoStatusFrame } from "./CatalogVideoStatus";
import VideoPlayer from "./player/VideoPlayer";

interface CatalogVideoProps {
	path: string;
	size: VideoSize | null;
	onSize: OnVideoSize;
	cover: string | null;
	hasCover: boolean;
}

const CatalogVideo = ({ path, size, onSize, cover, hasCover }: CatalogVideoProps) => {
	const { state, play, retry, onError, onLoadedMetadata } = useCatalogVideo(path, hasCover);
	const reportSize = useLoadedVideoSize(onSize);
	const label = new Path(path).nameWithExtension;

	if (state.status === "resolving" && cover)
		return <VideoStatusFrame busy cover={cover} label={label} size={size} status={state.status} />;
	if (state.status === "resolving")
		return (
			<Skeleton
				elementType="figure"
				isLoaded={false}
				label={label}
				style={{ aspectRatio: videoBoxAspectRatio(size) }}
				width="100%"
			>
				{null}
			</Skeleton>
		);
	if (state.status !== "ready")
		return (
			<CatalogVideoStatus cover={cover} label={label} onPlay={play} onRetry={retry} size={size} state={state} />
		);

	const onMetadata = (event: SyntheticEvent<HTMLVideoElement>) => {
		reportSize(event);
		onLoadedMetadata(event);
	};

	return (
		<VideoPlayer
			autoPlay={state.autoPlay}
			cover={cover}
			crossOrigin={state.stream ? "use-credentials" : undefined}
			label={t("editor.video.player.name", { name: label })}
			onError={onError}
			onLoadedMetadata={onMetadata}
			preload="metadata"
			size={size}
			takesFocus={state.autoPlay}
			url={state.src}
		/>
	);
};

export default CatalogVideo;
