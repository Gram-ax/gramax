import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { CopySource } from "@core/Resource/copiedFiles";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import generateUniqueID from "@core/utils/generateUniqueID";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import {
	type ClipboardComments,
	type CommentBodies,
	collectClipboardComments,
} from "@ext/markdown/elements/comment/edit/logic/clipboardComments";
import createPlainText from "@ext/markdown/elements/copyArticles/createPlainText";
import type { ClipboardOrigin } from "@ext/markdown/elements/copyArticles/handlers/clipboardOrigin";
import { addFileLinks } from "@ext/markdown/elements/copyArticles/handlers/fileLinks";
import { collectFiles, collectOpenApiRoots } from "@ext/markdown/elements/copyArticles/handlers/fragmentFiles";
import { writeLoneImage } from "@ext/markdown/elements/copyArticles/handlers/loneImage";
import { tableToTsv } from "@ext/markdown/elements/table/logic/tableTsv";
import type { JSONContent } from "@tiptap/core";
import { type Attrs, DOMSerializer, Fragment, type Node, type Schema } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";

interface CreatedFragment {
	fragment: Fragment;
	plainText: string;
	deleteRange?: { from: number; to: number };
}

export interface ClipboardSource extends Partial<CopySource> {
	origin?: ClipboardOrigin;
}

export interface GramaxClipboardData {
	copyPath: string;
	source?: ClipboardSource;
	range: { from: number; to: number };
	data: JSONContent;
	copiedAt?: number;
	copyId?: string;
	comments?: ClipboardComments;
	/** Base64 by `src`: the only way for a file into another workspace or app. */
	loadedFiles?: Record<string, string>;
}

export interface CopyOptions {
	cut?: boolean;
	comments?: CommentBodies;
	source?: ClipboardSource;
	apiUrlCreator?: ApiUrlCreator;
}

const isTitle = (view: EditorView, fragment: Fragment): boolean => {
	const firstNode = view.state.doc.firstChild;
	const firstFragment = fragment.firstChild;
	return firstNode === firstFragment;
};

const createTitleNode = (view: EditorView, fragment: Fragment): Node => {
	const node = fragment.firstChild;
	if (!node) return null;
	return view.state.schema.nodes.heading.create(null, node.content);
};

const createTitleHTML = (view: EditorView, fragment: Fragment) => {
	const node = fragment.firstChild;
	if (!node) return null;
	return DOMSerializer.fromSchema(view.state.schema).serializeNode(createTitleNode(view, fragment));
};

const createNodesJSON = (editor: EditorView, fragment: Fragment): string[] => {
	const nodes: string[] = [];
	fragment.forEach((node: Node, index: number) => {
		nodes.push((index === 0 && isTitle(editor, fragment) ? createTitleNode(editor, fragment) : node).toJSON());
	});
	return nodes;
};

/** Files that never reached the screen stay behind: their bytes are not in the browser. */
const collectLoadedFiles = (fragment: Fragment, resourceService: ResourceServiceType): Record<string, string> => {
	const loaded: Record<string, string> = {};
	for (const src of collectFiles(fragment)) {
		const buffer = resourceService.getBuffer(src);
		if (buffer?.length) loaded[src] = Buffer.from(buffer).toString("base64");
	}
	return loaded;
};

const createGramaxClipboardData = (
	view: EditorView,
	fragment: Fragment,
	articleProps: ClientArticleProps,
	resourceService: ResourceServiceType,
	comments?: CommentBodies,
	source?: ClipboardSource,
): GramaxClipboardData => {
	const { $from, $to } = view.state.selection;
	const copiedAt = Date.now();

	return {
		copyPath: articleProps?.logicPath || "",
		source,
		copiedAt,
		copyId: `${copiedAt}-${generateUniqueID(12)}`,
		range: { from: $from.pos, to: $to.pos },
		data: createNodesJSON(view, fragment),
		comments: collectClipboardComments(fragment, comments),
		loadedFiles: collectLoadedFiles(fragment, resourceService),
	};
};

// biome-ignore lint/suspicious/noExplicitAny: it's ok
const createTableFragment = (content: Fragment, schema: Schema<any, any>): CreatedFragment => {
	const tableFragment =
		content.firstChild.type.name === "table"
			? content
			: Fragment.empty.addToStart(schema.nodes.table.create(null, content));
	return {
		fragment: tableFragment,
		plainText: tableToTsv(tableFragment.firstChild),
	};
};

export const createCodeBlockFragment = (content: Fragment, schema: Schema, attrs: Attrs): Fragment => {
	const code = content.textBetween(0, content.size, "\n");
	return Fragment.from(schema.nodes.code_block.create(attrs, code ? schema.text(code) : null));
};

const createFragment = (view: EditorView): CreatedFragment => {
	const { $from, $to, ranges } = view.state.selection;
	const { doc, schema } = view.state;
	const parent = $from.node($from.depth - 2);
	const parentName = parent?.type?.name;
	const slice = doc.slice($from.pos, $to.pos);
	const range = window.getSelection()?.getRangeAt(0);

	const text = createPlainText(range);
	const fromNode = $from.node();
	const isSameNode = fromNode === $to.node();
	if (isSameNode && fromNode.type.spec.code) {
		return {
			fragment: createCodeBlockFragment(slice.content, schema, fromNode.attrs),
			plainText: text,
		};
	}

	if (parentName === "table" && ranges.length > 1)
		return createTableFragment(view.state.selection.content().content, schema);

	if (parentName === "doc" && $from.pos === doc.firstChild.nodeSize && $to.pos === doc.content.size)
		return {
			fragment: doc.slice(doc.firstChild.nodeSize, doc.content.size, true).content,
			plainText: text,
		};

	if (slice.content?.firstChild?.type?.name === "listItem") {
		const parent = (parentName === "doc" && $from.node($from.depth - 1)) || $from.node($from.depth - 2);
		return {
			fragment: Fragment.from(parent.copy(slice.content)),
			plainText: text,
			deleteRange: { from: $from.pos - 2, to: $to.pos },
		};
	}

	return { fragment: slice.content, plainText: text };
};

const getSerializedHTML = (view: EditorView, fragment: Fragment, source?: ClipboardSource): string => {
	const div = document.createElement("div");
	const serializedElement = DOMSerializer.fromSchema(view.state.schema).serializeFragment(fragment);
	div.appendChild(serializedElement);

	applyTableClipboardStyles(div);
	// On the web the files live in the browser's storage: nothing outside it can open them.
	if (getExecutingEnvironment() === "tauri" && source?.origin?.workspace && source.articlePath)
		addFileLinks(div, source.origin.workspace, source.articlePath);

	if (isTitle(view, fragment)) {
		const titleHTML = createTitleHTML(view, fragment);
		div.firstElementChild.replaceWith(titleHTML);
	}

	return new XMLSerializer().serializeToString(div);
};

const applyTableClipboardStyles = (root: HTMLElement) => {
	const tables = Array.from(root.querySelectorAll("table"));
	for (const tableEl of tables) {
		if (!(tableEl instanceof HTMLTableElement)) continue;

		tableEl.setAttribute("border", "1");
		tableEl.style.borderCollapse = "collapse";
		tableEl.style.borderSpacing = "0";
		tableEl.style.tableLayout = "fixed";

		const cells = Array.from(tableEl.querySelectorAll("th, td"));
		for (const cellEl of cells) {
			if (!(cellEl instanceof HTMLElement)) continue;

			cellEl.style.border = "1px solid #000";
			cellEl.style.padding = "2px 6px";
			cellEl.style.verticalAlign = "top";
		}

		const ps = Array.from(tableEl.querySelectorAll("th p, td p"));
		for (const pEl of ps) {
			if (!(pEl instanceof HTMLElement)) continue;
			pEl.style.margin = "0";
		}
	}
};

const getNodesData = (
	view: EditorView,
	articleProps: ClientArticleProps,
	resourceService: ResourceServiceType,
	comments?: CommentBodies,
	source?: ClipboardSource,
): {
	copyTypes: Record<string, string>;
	deleteRange: { from: number; to: number };
	fragment: Fragment;
	gramaxData: GramaxClipboardData;
} => {
	const { fragment, plainText, deleteRange } = createFragment(view);
	const gramaxData = createGramaxClipboardData(view, fragment, articleProps, resourceService, comments, source);
	return {
		copyTypes: {
			"text/gramax": JSON.stringify(gramaxData),
			"text/plain": plainText,
			"text/html": getSerializedHTML(view, fragment, source),
		},
		deleteRange,
		fragment,
		gramaxData,
	};
};

const rememberCopy = (fragment: Fragment, data: GramaxClipboardData, apiUrlCreator: ApiUrlCreator) => {
	const paths = collectFiles(fragment);
	if (!paths.length) return;
	const url = apiUrlCreator.rememberCopiedResources();
	const body = JSON.stringify({
		copyId: data.copyId,
		source: data.source,
		paths,
		openApi: collectOpenApiRoots(fragment),
	});
	void FetchService.fetch(url, body, MimeTypes.json, undefined, false);
};

export const copy = (
	view: EditorView,
	event: ClipboardEvent,
	articleProps: ClientArticleProps,
	resourceService: ResourceServiceType,
	options?: CopyOptions,
) => {
	const { from, to } = view.state.selection;
	const { tr } = view.state;
	if (from === to) return;

	const data = getNodesData(view, articleProps, resourceService, options?.comments, options?.source);
	for (const [type, value] of Object.entries(data.copyTypes)) event.clipboardData.setData(type, value);
	// The picture itself carries the bytes there; a second copy inside its HTML would only double the clipboard.
	writeLoneImage(data.fragment, resourceService, {
		gramax: JSON.stringify({ ...data.gramaxData, loadedFiles: undefined }),
		plain: data.copyTypes["text/plain"],
	});
	if (options?.apiUrlCreator) rememberCopy(data.fragment, data.gramaxData, options.apiUrlCreator);

	if (options?.cut) {
		if (data.deleteRange) {
			const clampedFrom = Math.max(Math.min(data.deleteRange.from, view.state.doc.content.size), 0);
			const clampedTo = Math.max(Math.min(data.deleteRange.to, view.state.doc.content.size), 0);
			tr.deleteRange(clampedFrom, clampedTo);
		} else tr.deleteSelection();
		view.dispatch(tr);
	}
};
