import Skeleton from "@components/Atoms/ImageSkeleton";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { cn } from "@core-ui/utils/cn";
import BlockCommentView from "@ext/markdown/elements/comment/edit/components/View/BlockCommentView";
import getVideoLayout from "@ext/markdown/elements/video/logic/getVideoLayout";
import isCatalogVideoPath from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import type { VideoSize } from "@ext/markdown/elements/video/logic/videoSize";
import CatalogVideo from "@ext/markdown/elements/video/render/components/CatalogVideo";
import ErrorVideo from "@ext/markdown/elements/video/render/components/ErrorVideo";
import StaticCatalogVideo from "@ext/markdown/elements/video/render/components/StaticCatalogVideo";
import type { OnVideoSize } from "@ext/markdown/elements/video/render/logic/useLoadedVideoSize";
import { useEffect, useState } from "react";
import RenderVideo from "./RenderVideo";
import VideoUploadStatus, { type VideoUploadState } from "./VideoUploadStatus";
import videoComponentStyles, { getVideoAspectRatio } from "./videoComponentStyles";

interface VideoComponentProps {
	path: string;
	className?: string;
	commentId?: string;
	staticSrc: string | null;
	size: VideoSize | null;
	onSize: OnVideoSize;
	upload?: VideoUploadState;
	isEditable?: boolean;
	cover: string | null;
	hasCover: boolean;
}

const LinkedVideo = ({ path, isEditable }: { path: string; isEditable: boolean }) => {
	const [isError, setIsError] = useState(!path?.length);
	const [isLoaded, setIsLoaded] = useState(false);
	const layout = getVideoLayout(path);
	const showSkeleton = !isError && !isLoaded;

	useEffect(() => {
		setIsError(!path?.length);
	}, [path]);

	return (
		<Skeleton
			isLoaded={!showSkeleton}
			style={showSkeleton ? { aspectRatio: getVideoAspectRatio(layout) } : { height: "100%" }}
			width="100%"
		>
			{isError ? (
				<ErrorVideo isEditable={isEditable} isNoneError={!path} />
			) : (
				<RenderVideo setIsError={setIsError} setIsLoaded={setIsLoaded} url={path} />
			)}
		</Skeleton>
	);
};

const VideoComponent = (props: VideoComponentProps) => {
	const { path, className, commentId, staticSrc, size, onSize, upload, isEditable = false, cover, hasCover } = props;
	const { isStatic, isStaticCli } = usePlatform();
	const isCatalogFile = isCatalogVideoPath(path);
	const catalogVideo =
		isStatic || isStaticCli ? (
			<StaticCatalogVideo
				cover={cover}
				hasCover={hasCover}
				onSize={onSize}
				path={path}
				size={size}
				src={staticSrc}
			/>
		) : (
			// A player already past its first frame shows no cover: it starts over when one comes or goes.
			<CatalogVideo
				cover={cover}
				hasCover={hasCover}
				key={`${path}:${hasCover}`}
				onSize={onSize}
				path={path}
				size={size}
			/>
		);

	return (
		<div className={cn(className, videoComponentStyles({ layout: getVideoLayout(path) }))} data-type="video">
			<BlockCommentView commentId={commentId}>
				{upload ? (
					<VideoUploadStatus {...upload} />
				) : isCatalogFile ? (
					catalogVideo
				) : (
					<LinkedVideo isEditable={isEditable} path={path} />
				)}
			</BlockCommentView>
		</div>
	);
};

export default VideoComponent;
