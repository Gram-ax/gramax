import useVideoBlockSize from "@ext/markdown/elements/video/edit/logic/useVideoBlockSize";
import useVideoFileUpload from "@ext/markdown/elements/video/edit/logic/useVideoFileUpload";
import { videoUploadIn } from "@ext/markdown/elements/video/edit/logic/videoUploads";
import { videoAspectRatio } from "@ext/markdown/elements/video/logic/videoSize";
import type { NodeViewProps } from "@tiptap/react";
import type { Attrs } from "prosemirror-model";
import { useCallback } from "react";

const useVideoBlock = ({ editor, node, getPos, decorations }: NodeViewProps) => {
	const { aspectRatio, onSize, withSize } = useVideoBlockSize(node);
	const uploading = videoUploadIn(decorations);
	const fileUpload = useVideoFileUpload({ editor, getPos });

	const updateAttributes = useCallback(
		(attributes: Attrs) => {
			if (!editor || editor.isDestroyed) return;
			const pos = getPos();
			if (typeof pos !== "number") return;
			const tr = editor.view.state.tr;
			for (const [key, value] of Object.entries(withSize(attributes))) tr.setNodeAttribute(pos, key, value);
			editor.view.dispatch(tr);
		},
		[editor, getPos, withSize],
	);

	return {
		updateAttributes,
		aspectRatio: uploading ? videoAspectRatio(uploading.size) : aspectRatio,
		onSize,
		uploading,
		fileInput: fileUpload?.inputProps ?? null,
		filePicker: fileUpload ? { open: fileUpload.open, isUploading: !!uploading } : null,
	};
};

export default useVideoBlock;
