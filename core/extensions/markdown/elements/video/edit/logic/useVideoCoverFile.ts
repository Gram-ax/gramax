import Path from "@core/FileProvider/Path/Path";
import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { storeImageFile } from "@ext/markdown/elements/image/edit/logic/saveImageFile";
import storesVideoFiles from "@ext/markdown/elements/video/edit/logic/storesVideoFiles";
import isCatalogVideoPath, {
	COVER_IMAGE_MIMES,
	isCoverImagePath,
} from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import type { NodeViewProps } from "@tiptap/react";
import { type ChangeEvent, useRef } from "react";

const VIDEO_COVER_ACCEPT = COVER_IMAGE_MIMES.join(",");

const useVideoCoverFile = ({ editor, getPos }: Pick<NodeViewProps, "editor" | "getPos">) => {
	const resourceService = ResourceService.value;
	const articleProps = ArticlePropsService.value;
	const inputRef = useRef<HTMLInputElement>(null);
	const latestPick = useRef(0);

	const videoBlock = () => {
		if (!editor || editor.isDestroyed) return null;
		const pos = getPos();
		const node = typeof pos === "number" ? editor.state.doc.nodeAt(pos) : null;
		return node?.type.name === "video" && isCatalogVideoPath(node.attrs.path)
			? { pos, path: node.attrs.path }
			: null;
	};

	const setCover = (cover: string | null, ofPath?: string): boolean => {
		const block = videoBlock();
		if (!block || (ofPath !== undefined && block.path !== ofPath)) return false;
		editor.view.dispatch(editor.state.tr.setNodeAttribute(block.pos, "cover", cover));
		return true;
	};

	const onChange = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = "";
		const block = videoBlock();
		if (!file || !block || !isCoverImagePath(new Path(file.name))) return;
		const pick = ++latestPick.current;
		const cover = await storeImageFile(file, articleProps.fileName, resourceService);
		if (!cover) return;
		if (pick !== latestPick.current || !setCover(cover, block.path)) await resourceService.deleteResource(cover);
	};

	const remove = () => {
		latestPick.current++;
		setCover(null);
	};

	if (!storesVideoFiles(editor, resourceService)) return null;

	return {
		open: () => inputRef.current?.click(),
		remove,
		inputProps: { ref: inputRef, onChange, accept: VIDEO_COVER_ACCEPT },
	};
};

export default useVideoCoverFile;
