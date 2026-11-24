import Path from "@core/FileProvider/Path/Path";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import OPEN_API_NAME from "@ext/markdown/elements/openApi/name";
import { isCatalogCoverPath } from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import type { Mark, Node } from "@tiptap/pm/model";

/**
 * Whether a file is still used is decided by three things together: the node is here, the parser registers its
 * path in the ResourceManager, and the article names the file -- or a node of `NAMES_FILES_UNSEEN` makes it parsed
 * anyway. `fileNodes.unit.test.ts` and `fileReferrers.int.test.ts` hold every node of the schema to it.
 */
export const FILE_ATTRS: Record<string, string> = {
	image: "src",
	inlineImage: "src",
	drawio: "src",
	diagrams: "src",
	mermaid: "src",
	"plant-uml": "src",
	bpmn: "src",
	[OPEN_API_NAME]: "src",
	// A video's own file follows the video (`followVideoFiles`); its cover is a picture like any other.
	video: "cover",
};

export const FILE_MARK = "file";

export const NAMES_FILES_UNSEEN = [OPEN_API_NAME];

export const fileAttrOf = (node: Node): string | null => FILE_ATTRS[node.type.name] ?? null;

export const fileOf = (node: Node): string | null => {
	const attr = fileAttrOf(node);
	const file: string | null = attr ? node.attrs[attr] : null;
	if (!file) return null;
	return node.type.name === "video" && !isCatalogCoverPath(file) ? null : file;
};

export const isNodeWithFile = (node: Node): boolean => !!fileOf(node);

/** The node's own file and those its attachment marks name. */
export const filesOf = (node: Node): string[] => {
	const files = node.marks.filter((mark) => mark.type.name === FILE_MARK).map((mark) => mark.attrs.resourcePath);
	return [fileOf(node), ...files].filter(Boolean);
};

/** An undo brings a file back only once it went to the trash; a redo deletes it only once the undo brought it. */
const deleting = new Set<Promise<unknown>>();
const restoring = new Set<Promise<unknown>>();

const track = (requests: Set<Promise<unknown>>, request: Promise<unknown>) => {
	requests.add(request);
	void request.catch(() => undefined).finally(() => requests.delete(request));
	return request;
};

export const deletionsSettled = async (): Promise<void> => {
	await Promise.allSettled([...deleting]);
};

export const restoreAfterDeletions = (restore: () => Promise<unknown>) =>
	track(restoring, deletionsSettled().then(restore));

const deleteAfterRestores = (deletion: () => Promise<unknown>) =>
	track(deleting, Promise.allSettled([...restoring]).then(deletion));

export const usesFile = (doc: Node, src: string): boolean => {
	const file = new Path(src).removeExtraSymbols.value;
	const isFile = (path: string) => !!path && new Path(path).removeExtraSymbols.value === file;
	let used = false;
	doc.descendants((node) => {
		used ||= filesOf(node).some(isFile);
		return !used;
	});
	return used;
};

export const deleteNodeFiles = (nodes: Node[], resourceService: ResourceServiceType) => {
	// prosemirror-tables puts one cell object into every cell of a selection: one file, one request.
	const files = new Set(nodes.map(fileOf).filter(Boolean));
	for (const file of files) void deleteAfterRestores(() => resourceService.deleteResource(file));
};

export const deleteMarkFiles = (marks: Mark[], resourceService: ResourceServiceType) => {
	const files = new Set(marks.filter((mark) => mark.type.name === FILE_MARK).map((mark) => mark.attrs.resourcePath));
	for (const file of files) void deleteAfterRestores(() => resourceService.deleteResource(file));
};
