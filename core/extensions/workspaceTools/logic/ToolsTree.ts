import type { Article } from "@core/FileStructue/Article/Article";
import type { Category } from "@core/FileStructue/Category/Category";
import type { Item } from "@core/FileStructue/Item/Item";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { MaterialIdentity } from "@ext/serach/Searcher";
import type { ToolsTreeNode } from "../model/types";

export type ToolsTreeSource = {
	id: string;
	path: string;
	title: string;
	hasContent: boolean;
	/** The article's text without markup, as the catalog tab describes its items. */
	description: string;
	isFolder: boolean;
	material?: MaterialIdentity;
	children: ToolsTreeSource[];
};

export type ToolsTreeChange = Omit<ToolsTreeSource, "children"> & { parentId: string | null };

export type ToolsTreeOverlay = { changed: ToolsTreeChange[]; deleted: string[] };

export type SelectableTool = { id: string; path: string };

type Node = { source: Omit<ToolsTreeSource, "children">; parent: Node | null; children: Node[] };

const MARKUP = /!?\[([^\]]*)\]\([^)]*\)|<[^>]*>|[#>*_`~|]+/g;
/** Tags and fences of the legacy syntax on a line of their own (`[drawio:./a.svg]`, `[/tabs]`, `:::note`) and Markdoc tags. */
const GRAMAX_SYNTAX = /^[ \t]*(?:\[\/?[a-z][\w-]*(?::[^\]]*)?\]|:::.*)[ \t]*$|\{%.*?%\}/gm;

export const plainText = (markup: string): string =>
	markup
		.replace(GRAMAX_SYNTAX, " ")
		.replace(MARKUP, (_, label?: string) => ` ${label ?? ""} `)
		.replace(/\s+/g, " ")
		.trim();

/** A tool is empty when its file holds nothing but blanks: an image or a video alone is content. */
export const readToolContent = async (
	article: Article,
): Promise<Pick<ToolsTreeSource, "hasContent" | "description">> => {
	if (!article.hasContent()) return { hasContent: false, description: "" };
	try {
		const raw = await article.getContent();
		return { hasContent: !!raw.trim(), description: plainText(raw) };
	} catch {
		return { hasContent: false, description: "" };
	}
};

export const readToolsTreeSource = async (
	folder: Category,
	sourceOf: (item: Item) => Pick<ToolsTreeSource, "path" | "material">,
): Promise<ToolsTreeSource[]> =>
	Promise.all(
		folder.items.map(async (item) => {
			const isFolder = item.type === ItemType.category;
			return {
				id: item.getFileName(),
				...sourceOf(item),
				title: item.getTitle(),
				...(await readToolContent(item as Article)),
				isFolder,
				children: isFolder ? await readToolsTreeSource(item as Category, sourceOf) : [],
			};
		}),
	);

const detach = (node: Node) => {
	if (!node.parent) return;
	const siblings = node.parent.children;
	siblings.splice(siblings.indexOf(node), 1);
};

const isWithin = (node: Node, ancestor: Node): boolean => {
	for (let current = node; current; current = current.parent) if (current === ancestor) return true;
	return false;
};

const isSelectable = ({ source, children }: Node): boolean => !children.length && source.hasContent;

const toTreeNodes = (nodes: Node[]): ToolsTreeNode[] =>
	nodes.map((node) => {
		const selectable = isSelectable(node);
		return {
			id: node.source.id,
			title: node.source.title,
			description: node.source.description,
			selectable,
			material: !node.source.isFolder || selectable ? node.source.material : undefined,
			children: toTreeNodes(node.children),
		};
	});

const selectableIn = (nodes: Node[]): SelectableTool[] =>
	nodes.flatMap((node) =>
		isSelectable(node) ? [{ id: node.source.id, path: node.source.path }] : selectableIn(node.children),
	);

/** Lays the working tree over the published one: a changed tool moves to its current parent folder, or the group. */
const layTools = (published: ToolsTreeSource[], { changed, deleted }: ToolsTreeOverlay): Node[] => {
	const root: Node = { source: null, parent: null, children: [] };
	const byPath = new Map<string, Node>();

	const plant = (sources: ToolsTreeSource[], parent: Node) => {
		for (const { children, ...source } of sources) {
			const node: Node = { source, parent, children: [] };
			parent.children.push(node);
			byPath.set(source.path, node);
			plant(children, node);
		}
	};
	plant(published, root);

	for (const path of deleted) {
		const node = byPath.get(path);
		if (!node) continue;
		byPath.delete(path);
		const siblings = node.parent.children;
		siblings.splice(siblings.indexOf(node), 1, ...node.children);
		for (const child of node.children) child.parent = node.parent;
	}

	const moves = changed.map(({ parentId, ...source }): [Node, string | null] => {
		const node = byPath.get(source.path) ?? { source, parent: null, children: [] };
		node.source = source;
		byPath.set(source.path, node);
		return [node, parentId];
	});

	const folders = new Map<string, Node>();
	const addFolders = (nodes: Node[]) => {
		for (const node of nodes) {
			if (node.source.isFolder && !folders.has(node.source.id)) folders.set(node.source.id, node);
			addFolders(node.children);
		}
	};
	addFolders(root.children);
	addFolders(moves.map(([node]) => node));

	for (const [node, parentId] of moves) {
		const folder = (parentId && folders.get(parentId)) || root;
		const parent = isWithin(folder, node) ? root : folder;
		if (node.parent === parent) continue;
		detach(node);
		node.parent = parent;
		parent.children.push(node);
	}

	return root.children;
};

export const buildToolsTree = (published: ToolsTreeSource[], overlay: ToolsTreeOverlay): ToolsTreeNode[] =>
	toTreeNodes(layTools(published, overlay));

/** The tools the tree lets pick, each with the path of its file: a file name repeats across folders. */
export const listSelectableTools = (published: ToolsTreeSource[], overlay: ToolsTreeOverlay): SelectableTool[] =>
	selectableIn(layTools(published, overlay));
