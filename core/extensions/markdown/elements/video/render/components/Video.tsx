import { ArticleComponentResizer } from "@ext/article/Components/ArticleComponentResizer";
import t from "@ext/localization/locale/translate";
import { resolveFloat } from "@ext/markdown/elements/float/edit/logic/resolveFloat";
import type { FloatAlign } from "@ext/markdown/elements/float/edit/model/types";
import catalogVideoCaption from "@ext/markdown/elements/video/logic/catalogVideoCaption";
import getVideoLayout from "@ext/markdown/elements/video/logic/getVideoLayout";
import isCatalogVideoPath from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import {
	parseVideoSize,
	type VideoSize,
	videoAspectRatio,
	videoBoxAspectRatio,
} from "@ext/markdown/elements/video/logic/videoSize";
import type { OnVideoSize } from "@ext/markdown/elements/video/render/logic/useLoadedVideoSize";
import useVideoCover from "@ext/markdown/elements/video/render/logic/useVideoCover";
import { useState } from "react";
import VideoComponent from "./VideoComponent";
import type { VideoUploadState } from "./VideoUploadStatus";
import { getVideoResizerClassName } from "./videoComponentStyles";

interface VideoProps {
	path: string;
	title: string;
	noEm?: boolean;
	commentId?: string;
	isPrint?: boolean;
	scale?: number | string;
	staticSrc: string | null;
	cover: string | null;
	coverSrc: string | null;
	inEditor?: boolean;
	width: string | null;
	height: string | null;
	float?: FloatAlign;
	onSize?: OnVideoSize;
	upload?: VideoUploadState;
	isEditable?: boolean;
}

const PrintedVideoCover = ({ url, size }: { url: string; size: VideoSize | null }) => (
	<div className="mb-[0.5em] break-inside-avoid" data-component="image">
		<img
			alt=""
			className="block max-h-[32em] w-full object-contain"
			src={url}
			style={{ aspectRatio: videoBoxAspectRatio(size) }}
		/>
	</div>
);

const Video = (props: VideoProps) => {
	const {
		path,
		title,
		noEm,
		isPrint,
		commentId,
		scale,
		staticSrc,
		inEditor,
		width,
		height,
		float,
		onSize,
		upload,
		isEditable,
		cover,
		coverSrc,
	} = props;
	const [loadedSize, setLoadedSize] = useState<VideoSize>();
	const resolvedCover = useVideoCover(cover, coverSrc, isPrint);
	const size = parseVideoSize(width, height);
	const resolvedFloat = resolveFloat(float);

	if (isPrint && isCatalogVideoPath(path))
		return (
			<>
				{resolvedCover.url && <PrintedVideoCover size={size} url={resolvedCover.url} />}
				<span data-type="video">
					{catalogVideoCaption(path)}
					{title && !noEm && <span> — {title}</span>}
				</span>
			</>
		);

	if (isPrint)
		return (
			<a data-type="video" href={path} rel="noreferrer" target="_blank">
				{t("editor.video.name")}
				{title && !noEm && <span>:{title}</span>}
			</a>
		);

	const layout = getVideoLayout(path);
	const video = (
		<VideoComponent
			className="video-component"
			commentId={commentId}
			cover={resolvedCover.url}
			hasCover={resolvedCover.hasCover}
			isEditable={isEditable}
			onSize={onSize ?? setLoadedSize}
			path={path}
			size={size}
			staticSrc={staticSrc}
			upload={upload}
		/>
	);

	const caption = title && !noEm && <em>{title}</em>;

	return (
		<div
			data-component="video"
			data-float={!inEditor ? resolvedFloat : undefined}
			data-resize-container
			data-type="video"
		>
			{inEditor ? (
				<>
					{video}
					{caption}
				</>
			) : (
				<ArticleComponentResizer
					aspectRatio={videoAspectRatio(loadedSize ?? size) ?? (layout === "vertical" ? 9 / 16 : undefined)}
					className={getVideoResizerClassName(layout)}
					defaultScale={layout === "vertical" && !resolvedFloat ? undefined : "100%"}
					disabled
					float={resolvedFloat}
					isPrint={isPrint}
					scale={scale}
				>
					<>
						{video}
						{caption}
					</>
				</ArticleComponentResizer>
			)}
		</div>
	);
};

export default Video;
