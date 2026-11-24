import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import type { EditorView } from "prosemirror-view";
import createImages from "./createImages";

const isInTitle = (view: EditorView): boolean => {
	const {
		doc,
		selection: { $from, $to },
	} = view.state;
	return $from.parent === doc.firstChild || $to.parent === doc.firstChild;
};

/** Article titles cannot contain inline images. Other editors use createImages directly. */
const createArticleImages = (
	files: File[],
	view: EditorView,
	fileName: string,
	resourceService: ResourceServiceType,
	caption?: string,
) => createImages(files, view, fileName, resourceService, caption, isInTitle);

export default createArticleImages;
