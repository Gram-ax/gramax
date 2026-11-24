import Path from "@core/FileProvider/Path/Path";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import {
	type ClipboardOrigin,
	isSameClipboardOrigin,
} from "@ext/markdown/elements/copyArticles/handlers/clipboardOrigin";
import type { GramaxClipboardData } from "@ext/markdown/elements/copyArticles/handlers/copy";
import { collectFiles, collectOpenApiRoots } from "@ext/markdown/elements/copyArticles/handlers/fragmentFiles";
import {
	FILE_MARK,
	fileAttrOf,
	fileOf,
	isNodeWithFile,
	usesFile,
} from "@ext/markdown/elements/onDocChange/resourceDeletions";
import type { Attrs, Fragment, Mark, Node } from "@tiptap/pm/model";

export type CopiedFiles = Map<string, string | null>;

export interface PastedFiles {
	copied: CopiedFiles;
	bundled: Record<string, string[]>;
}

export const copyPastedFiles = async (
	node: Node,
	copyData: GramaxClipboardData,
	target: ClipboardOrigin,
	apiUrlCreator: ApiUrlCreator,
	resourceService: ResourceServiceType,
): Promise<PastedFiles> => {
	const files = collectFiles(node);
	const pasted: PastedFiles = { copied: new Map(files.map((src) => [src, null])), bundled: {} };
	if (!files.length) return pasted;
	// Another workspace or server may hold a same-named catalog with a different file at that path.
	if (isSameClipboardOrigin(copyData.source?.origin, target))
		Object.assign(pasted, await copyFromSource(node, files, copyData, apiUrlCreator, resourceService));
	await placeLoadedFiles(pasted.copied, copyData.loadedFiles, resourceService);
	return pasted;
};

/** A file the source did not give is written from the bytes the copy carried, as a file the user uploads. */
const placeLoadedFiles = async (
	copied: CopiedFiles,
	loadedFiles: Record<string, string> | undefined,
	resourceService: ResourceServiceType,
) => {
	for (const [src, copy] of copied) {
		const bytes = loadedFiles?.[src];
		if (copy || !bytes) continue;
		const placed = await resourceService.setResource(new Path(src).nameWithExtension, Buffer.from(bytes, "base64"));
		copied.set(src, placed || null);
	}
};

const copyFromSource = async (
	node: Node,
	files: string[],
	copyData: GramaxClipboardData,
	apiUrlCreator: ApiUrlCreator,
	resourceService: ResourceServiceType,
): Promise<PastedFiles> => {
	const copied: CopiedFiles = new Map(files.map((src) => [src, null]));
	const url = apiUrlCreator.copyArticleResources(resourceService.id, resourceService.provider);
	const body = JSON.stringify({
		source: copyData.source,
		copiedAt: copyData.copiedAt,
		copyId: copyData.copyId,
		paths: files,
		openApi: collectOpenApiRoots(node),
	});
	const res = await FetchService.fetch<{ paths: (string | null)[]; bundled: Record<string, string[]> }>(
		url,
		body,
		MimeTypes.json,
	);
	if (!res.ok) return { copied, bundled: {} };

	const { paths, bundled } = await res.json();
	files.forEach((src, index) => copied.set(src, paths[index]));
	return { copied, bundled };
};

export const isLostFile = (src: string, copied: CopiedFiles): boolean => copied.has(src) && !copied.get(src);

export const dropsWithLostFile = (node: Node): boolean => isNodeWithFile(node) && node.type.name !== "video";

export const pointToCopiedFile = (node: Node, attrs: Attrs, copied: CopiedFiles): Attrs => {
	const file = fileOf(node);
	if (!file || !copied.has(file)) return attrs;
	return { ...attrs, [fileAttrOf(node)]: copied.get(file) ?? null };
};

export const pointMarkToCopiedFile = (mark: Mark, copied: CopiedFiles, apiUrlCreator: ApiUrlCreator): Mark | null => {
	const { resourcePath } = mark.attrs;
	if (mark.type.name !== FILE_MARK || !copied.has(resourcePath)) return mark;

	const copy = copied.get(resourcePath);
	if (!copy) return null;
	return mark.type.create({
		...mark.attrs,
		resourcePath: copy,
		href: apiUrlCreator.getArticleResource(copy).toString(),
	});
};

const SIMPLE_TABLE_CELLS = new Set(["tableCell_simple", "tableHeader_simple"]);

const isTableCell = (node: Node) =>
	["cell", "header_cell"].includes(node.type.spec.tableRole) || SIMPLE_TABLE_CELLS.has(node.type.name);

/** A table cell stays, emptied: otherwise the cells after it shift into the wrong columns. */
export const withoutLostFiles = (node: Node, attrs: Attrs, content: Fragment): Node | null => {
	if (node.type.validContent(content)) return node.type.create(attrs, content, node.marks);
	if (node.type === node.type.schema.topNodeType)
		return content.size ? node.type.create(attrs, content, node.marks) : null;
	if (isTableCell(node)) return node.type.createAndFill(attrs, null, node.marks);
	return null;
};

export const getMissingFiles = (copied: CopiedFiles): string[] =>
	[...copied].filter(([, copy]) => !copy).map(([src]) => src.split("/").pop());

/** `doc` -- where the paste landed; without it, every copy is unused. */
export const getUnusedCopies = ({ copied, bundled }: PastedFiles, doc?: Node): string[] =>
	[...copied.values()]
		.filter((copy) => copy && !(doc && usesFile(doc, copy)))
		.flatMap((copy) => [copy, ...(bundled[copy] ?? [])]);
