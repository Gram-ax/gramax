import { mapFragment } from "@ext/markdown/elements/copyArticles/plugins/transformPastedTypes";
import isCatalogVideoPath, { isCatalogCoverPath } from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import { type Fragment, type Node, Slice } from "@tiptap/pm/model";

const isVideo = (node: Node) => node.type.name === "video";

const showsFile = (node: Node) => isCatalogVideoPath(node.attrs.path);

const namesFile = (node: Node) => showsFile(node) || isCatalogCoverPath(node.attrs.cover);

const hasVideo = (fragment: Fragment, matches: (node: Node) => boolean) => {
	let found = false;
	fragment.descendants((node) => {
		found ||= isVideo(node) && matches(node);
		return !found;
	});
	return found;
};

const withoutFiles = (node: Node) =>
	node.type.create(
		{ ...node.attrs, path: showsFile(node) ? "" : node.attrs.path, cover: null },
		node.content,
		node.marks,
	);

/** Content parsed from the clipboard names no source article, so a block's files cannot be brought: the block lands without them. */
export const withoutPastedVideoFiles = (slice: Slice): { slice: Slice; cleared: boolean } => {
	if (!hasVideo(slice.content, namesFile)) return { slice, cleared: false };
	const content = mapFragment(slice.content, (node) =>
		isVideo(node) && namesFile(node) ? withoutFiles(node) : node,
	);
	return { slice: new Slice(content, slice.openStart, slice.openEnd), cleared: hasVideo(slice.content, showsFile) };
};

export const hasVideoWithoutFile = (slice: Slice) => hasVideo(slice.content, (node) => !node.attrs.path);
