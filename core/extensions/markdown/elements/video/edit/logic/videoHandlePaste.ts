import insertVideoFiles from "@ext/markdown/elements/video/edit/logic/insertVideoFiles";
import { isVideoUpload } from "@ext/markdown/elements/video/edit/logic/videoFile";
import type { VideoUploadTarget } from "@ext/markdown/elements/video/edit/logic/videoUpload";
import type { EditorView } from "prosemirror-view";

const videoHandlePaste = (view: EditorView, event: ClipboardEvent, target: VideoUploadTarget): boolean => {
	const videos = Array.from(event.clipboardData.files).filter(isVideoUpload);
	if (!videos.length) return false;
	void insertVideoFiles(view, videos, target);
	return true;
};

export default videoHandlePaste;
