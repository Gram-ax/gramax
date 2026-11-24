import t from "@ext/localization/locale/translate";
import type { VideoSize } from "@ext/markdown/elements/video/logic/videoSize";
import { Button } from "@ui-kit/Button";
import { Loader } from "@ui-kit/Loader";
import { StatusMessage, VideoFileName, VideoStatusFrame } from "./CatalogVideoStatus";

export interface VideoUploadState {
	name: string;
	size: VideoSize | null;
	onCancel: () => void;
}

const VideoUploadStatus = ({ name, size, onCancel }: VideoUploadState) => (
	<VideoStatusFrame busy label={name} size={size} status="uploading">
		<Loader size="md" />
		<StatusMessage text={t("editor.video.uploading")} />
		<VideoFileName label={name} />
		<Button onClick={onCancel} size="sm" variant="outline">
			{t("cancel")}
		</Button>
	</VideoStatusFrame>
);

export default VideoUploadStatus;
