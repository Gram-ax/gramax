import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { uploadIntoVideoBlock } from "@ext/markdown/elements/video/edit/logic/insertVideoFiles";
import storesVideoFiles from "@ext/markdown/elements/video/edit/logic/storesVideoFiles";
import { VIDEO_FILE_ACCEPT } from "@ext/markdown/elements/video/edit/logic/videoFile";
import { videoUploadTargetOf } from "@ext/markdown/elements/video/edit/logic/videoUpload";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { NodeViewProps } from "@tiptap/react";
import { type ChangeEvent, useRef } from "react";

const useVideoFileUpload = ({ editor, getPos }: Pick<NodeViewProps, "editor" | "getPos">) => {
	const apiUrlCreator = useApiUrlCreator();
	const resourceService = ResourceService.value;
	const articleProps = ArticlePropsService.value ?? getEditorContext(editor).articleProps;
	const sourceName = useCatalogPropsStore((state) => state.data?.sourceName);
	const inputRef = useRef<HTMLInputElement>(null);

	const onChange = (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = "";
		if (!file || !editor || editor.isDestroyed) return;
		const target = videoUploadTargetOf({
			apiUrlCreator,
			articleProps,
			resourceService,
			catalogProps: { sourceName },
		});
		void uploadIntoVideoBlock(editor.view, getPos, file, target);
	};

	if (!storesVideoFiles(editor, resourceService)) return null;

	return {
		open: () => inputRef.current?.click(),
		inputProps: { ref: inputRef, onChange, accept: VIDEO_FILE_ACCEPT },
	};
};

export default useVideoFileUpload;
