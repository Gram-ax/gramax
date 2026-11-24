import Path from "@core/FileProvider/Path/Path";
import t from "@ext/localization/locale/translate";
import { type VideoSize, videoBoxAspectRatio } from "@ext/markdown/elements/video/logic/videoSize";
import { withPreviewFrame } from "@ext/markdown/elements/video/render/logic/useCatalogVideo";
import useLoadedVideoSize, { type OnVideoSize } from "@ext/markdown/elements/video/render/logic/useLoadedVideoSize";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import VideoPlayer from "./player/VideoPlayer";

interface StaticCatalogVideoProps {
	path: string;
	src: string | null;
	size: VideoSize | null;
	onSize: OnVideoSize;
	cover: string | null;
	hasCover: boolean;
}

const StaticCatalogVideo = ({ path, src, size, onSize, cover, hasCover }: StaticCatalogVideoProps) => {
	const reportSize = useLoadedVideoSize(onSize);
	const name = new Path(path).nameWithExtension;
	if (src)
		return (
			<VideoPlayer
				cover={cover}
				label={t("editor.video.player.name", { name })}
				onLoadedMetadata={reportSize}
				preload="metadata"
				size={size}
				url={hasCover ? src : withPreviewFrame(src)}
			/>
		);

	return (
		<figure aria-label={name} className="flex w-full flex-col gap-2">
			{cover && (
				<img
					alt=""
					className="w-full rounded-lg object-contain"
					src={cover}
					style={{ aspectRatio: videoBoxAspectRatio(size) }}
				/>
			)}
			<div className="flex w-full items-center gap-2 rounded-lg border border-secondary-border bg-secondary-bg px-3 py-2 text-sm text-secondary-fg">
				<Icon icon="video" />
				<TextOverflowTooltip className="min-w-0 flex-1">{name}</TextOverflowTooltip>
			</div>
		</figure>
	);
};

export default StaticCatalogVideo;
