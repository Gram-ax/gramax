import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import sendBug from "@ext/bugsnag/logic/sendBug";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import {
	type ClipboardOrigin,
	isSameClipboardOrigin,
} from "@ext/markdown/elements/copyArticles/handlers/clipboardOrigin";
import type { GramaxClipboardData } from "@ext/markdown/elements/copyArticles/handlers/copy";
import { readGramaxClipboard } from "@ext/markdown/elements/copyArticles/handlers/loneImage";
import {
	type CopiedFiles,
	copyPastedFiles,
	dropsWithLostFile,
	getMissingFiles,
	getUnusedCopies,
	isLostFile,
	type PastedFiles,
	pointMarkToCopiedFile,
	pointToCopiedFile,
	withoutLostFiles,
} from "@ext/markdown/elements/copyArticles/handlers/paste/copyPastedFiles";
import { insertSlice } from "@ext/markdown/elements/copyArticles/handlers/paste/insertSlice";
import {
	finishPendingPaste,
	type PendingPaste,
	startPendingPaste,
} from "@ext/markdown/elements/copyArticles/handlers/paste/pendingPaste";
import {
	PastedComments,
	processMarks,
	type RestoreCommentProps,
	restoreComment,
} from "@ext/markdown/elements/copyArticles/handlers/paste/processMarks";
import headingPasteFormatter from "@ext/markdown/elements/heading/edit/logic/headingPasteFormatter";
import { fileOf } from "@ext/markdown/elements/onDocChange/resourceDeletions";
import pastedVideoPath from "@ext/markdown/elements/video/edit/logic/pastedVideoPath";
import isCatalogVideoPath from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import { readyToPlace } from "@ext/markdown/elementsUtils/cursorFunctions";
import { closeHistory } from "@tiptap/pm/history";
import { type Attrs, Fragment, type Mark, Node, Slice } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { handlePaste } from "prosemirror-tables";

interface CreateProps {
	node: Node;
	view: EditorView;
	event: ClipboardEvent;
	copyData: GramaxClipboardData;
	apiUrlCreator: ApiUrlCreator;
	catalogProps: ClientCatalogProps;
	resourceService: ResourceServiceType;
	origin: ClipboardOrigin;
	tr: Transaction;
}
interface FilterProps {
	view: EditorView;
	node: Node;
	attrs: Attrs;
	copyData: GramaxClipboardData;
	headingAllowed: boolean;
	apiUrlCreator: ApiUrlCreator;
	resourceService: ResourceServiceType;
	catalogProps: ClientCatalogProps;
	origin: ClipboardOrigin;
	copied: CopiedFiles;
}

interface PasteProps {
	view: EditorView;
	event: ClipboardEvent;
	apiUrlCreator: ApiUrlCreator;
	resourceService: ResourceServiceType;
	catalogProps: ClientCatalogProps;
	/** Where the paste lands — a source is re-read only from the workspace it was copied in. */
	origin: ClipboardOrigin;
}

interface HandleNodesProps extends Omit<FilterProps, "catalogProps"> {
	isStorageConnected: boolean;
	comments: PastedComments;
}

type ClipboardItems = Record<string, string>;

type PrepareProps = Pick<FilterProps, "apiUrlCreator" | "resourceService" | "copyData" | "origin" | "copied">;

const prepareAttrs = async (node: Node, { apiUrlCreator, resourceService, copyData, origin, copied }: PrepareProps) => {
	const attrs = { ...node.attrs };

	if (node.type.name === "icon" && attrs.svg) {
		const res = await FetchService.fetch(apiUrlCreator.createCustomIcon(), JSON.stringify(attrs));
		if (!res.ok) return;
		attrs.code = await res.json();
	}

	if (node.type.name === "video") {
		const owner = { apiUrlCreator, resourceService };
		attrs.path = await pastedVideoPath(attrs.path, owner, copyData?.source, origin);
		if (!isCatalogVideoPath(attrs.path)) return { ...attrs, cover: null, nodeName: node.type.name };
	}

	return { ...pointToCopiedFile(node, attrs, copied), nodeName: node.type.name };
};

const handleNodeCommentary = async (node: Node, props: Omit<RestoreCommentProps, "id">): Promise<Node> => {
	if (!node.attrs?.comment?.id) return node;

	const id = await restoreComment({ ...props, id: node.attrs.comment.id });
	// Nothing behind it — clear the attribute so the block doesn't keep the comment styling.
	return node.type.create({ ...node.attrs, comment: { id: id ?? null } }, node.content, node.marks);
};

const handleNodes = async (props: HandleNodesProps): Promise<Node | null> => {
	const { view, node, attrs, apiUrlCreator, headingAllowed, copyData, isStorageConnected, comments, copied } = props;
	const newChildren = [];
	let dropped = false;

	for (let index = 0; index < node.content.childCount; index++) {
		const child = node.content.child(index);
		if (dropsWithLostFile(child) && isLostFile(fileOf(child), copied)) {
			dropped = true;
			continue;
		}
		let newChild = child;

		if (Object.keys(newChild.attrs).length > 0 && !child.isText) {
			const newAttrs = await prepareAttrs(child, props);
			newChild = child.type.create(newAttrs, child.content, child.marks);
		}

		newChild = await handleNodeCommentary(newChild, {
			apiUrlCreator,
			copyData,
			comments,
			isStorageConnected,
		});

		if (!headingAllowed && newChild.type.name === "heading") newChild = headingPasteFormatter(view.state, newChild);

		if (newChild.isText && newChild.marks.length > 0) {
			const processedMarks = await processMarks({
				marks: newChild.marks.map((mark) => pointMarkToCopiedFile(mark, copied, apiUrlCreator)).filter(Boolean),
				apiUrlCreator,
				copyData,
				comments,
				isStorageConnected,
			});
			newChildren.push(newChild.mark(processedMarks));
		} else if (newChild.childCount > 0) {
			const handled = await handleNodes({ ...props, node: newChild, attrs: newChild.attrs });
			if (handled) newChildren.push(handled);
			else dropped = true;
		} else {
			newChildren.push(newChild);
		}
	}

	if (node.type.name === "text") return view.state.schema.text(node.text, node.marks);
	const content = Fragment.from(newChildren);
	return dropped ? withoutLostFiles(node, attrs, content) : node.type.create(attrs, content, node.marks);
};

const mergeMarksToTextNodes = (node: Node, marks: readonly Mark[]): Node => {
	if (marks.length === 0) return node;
	if (node.isText) {
		const existingTypes = new Set(node.marks.map((m) => m.type));
		const additional = marks.filter((m) => !existingTypes.has(m.type));
		if (additional.length === 0) return node;
		return node.type.schema.text(node.text, [...node.marks, ...additional]);
	}
	const children: Node[] = [];
	for (let i = 0; i < node.childCount; i++) children.push(mergeMarksToTextNodes(node.child(i), marks));
	return node.type.create(node.attrs, Fragment.from(children), node.marks);
};

const handleCodeBlock = (data: ClipboardItems, view: EditorView): Slice => {
	const { $from } = view.state.selection;
	const parent = $from?.parent;
	if (parent?.type?.spec?.code && data["text/plain"]) {
		const plainText = data["text/plain"].replace(/\r\n?/g, "\n");
		return new Slice(Fragment.from(view.state.schema.text(plainText)), 0, 0);
	}
};

const hasChildNodeText = (node: Node): boolean => {
	for (let index = 0; index < node.content.childCount; index++) {
		const child = node.content.child(index);

		if (child.type.name.includes("list")) continue;
		if ((child.isTextblock || child.isText) && child.textContent.length) return true;
	}

	return false;
};

const handleListItem = (view: EditorView, node: Node): Slice => {
	const parent = node.content.firstChild?.firstChild;
	const selectionNode = view.state.selection.$from.node(view.state.selection.$from.depth - 1);
	const cursorInListItem = selectionNode?.type?.name === "listItem";
	if (!cursorInListItem || hasChildNodeText(selectionNode)) return;

	if (parent && parent.type.name === "listItem") {
		const paragraph = parent.firstChild;
		if (paragraph && paragraph.type.name === "paragraph") {
			const remainingContent = [];

			parent.content.forEach((child, _, index) => {
				if (index > 0) remainingContent.push(child);
			});

			node.content.firstChild.forEach((child, _, index) => {
				if (index > 0) remainingContent.push(child);
			});

			node.content.forEach((child, _, index) => {
				if (index > 0) remainingContent.push(child);
			});

			const newFragment = Fragment.fromArray([paragraph, ...remainingContent]);

			return new Slice(newFragment, 0, 0);
		}
	}
};

const proceedNodes = async (props: FilterProps & { comments: PastedComments }) => {
	const { node, view, catalogProps } = props;
	const isStorageConnected = catalogProps?.sourceName?.length > 0;

	if (node.type.name === "text") {
		const newMarks = node.marks;
		return view.state.schema.text(node.text, newMarks);
	}

	return await handleNodes({ ...props, isStorageConnected });
};

const handleOthers = (view: EditorView, node: Node): Slice => {
	const slice = node.slice(0, node.content.size);
	if (handlePaste(view, null, slice)) return;
	return slice;
};

const handleNodesPaste = (data: ClipboardItems, view: EditorView, node: Node): boolean => {
	const slice = handleCodeBlock(data, view) || handleListItem(view, node);
	if (slice) {
		insertSlice(view.state.tr, view, slice);
		return true;
	}

	return false;
};

const landWherePasted = (view: EditorView, pending: PendingPaste) => {
	// Arriving after the files, the paste must stay its own undo step, apart from typing done meanwhile.
	view.dispatch(closeHistory(view.state.tr.setSelection(pending.bookmark.resolve(view.state.doc))));
};

const reportMissingFiles = (copied: CopiedFiles, fromElsewhere: boolean) => {
	const missing = getMissingFiles(copied);
	if (!missing.length) return;
	const key = fromElsewhere ? "files-not-pasted.desc-elsewhere" : "files-not-pasted.desc";
	const messageTemplate = { key, values: { files: missing.join(", ") } };
	ErrorConfirmService.notify(
		new DefaultError(t("files-not-pasted.title"), null, { messageTemplate }, true, t("files-not-pasted.title")),
	);
};

const createNodes = async (props: CreateProps) => {
	const { event, view, node, apiUrlCreator, resourceService, copyData, catalogProps, origin } = props;

	const clipboardData: ClipboardItems = {};
	Array.from(event.clipboardData.items).forEach((item) => {
		clipboardData[item.type] = event.clipboardData.getData(item.type);
	});

	// Where the paste was made decides what it may hold, not where the caret moved while files were copied.
	const headingAllowed = readyToPlace(view.state, "heading");
	const pending = startPendingPaste(view);
	const fromElsewhere = !isSameClipboardOrigin(copyData.source?.origin, origin);
	let pasted: PastedFiles = { copied: new Map(), bundled: {} };
	let landed = false;
	try {
		pasted = await copyPastedFiles(node, copyData, origin, apiUrlCreator, resourceService);
		const { copied } = pasted;
		const attrs = await prepareAttrs(node, { apiUrlCreator, resourceService, copyData, origin, copied });
		let newNode = await proceedNodes({
			node,
			view,
			attrs,
			apiUrlCreator,
			resourceService,
			headingAllowed,
			copyData,
			catalogProps,
			origin,
			comments: new PastedComments(),
			copied,
		});

		if (pending.cancelled || view.isDestroyed) return;
		if (!newNode) return reportMissingFiles(copied, fromElsewhere);
		landWherePasted(view, pending);

		const { from, to } = view.state.selection;
		const firstChild = node.firstChild;
		const isCursorInSingleInlineContent =
			from === to &&
			node.childCount === 1 &&
			(firstChild?.isTextblock || firstChild?.isText) &&
			!firstChild?.type?.spec?.code;

		if (isCursorInSingleInlineContent) {
			const activeMarks = view.state.doc
				.resolve(Math.min(Math.max(from + 1, 0), view.state.doc.content.size))
				.marks();
			newNode = mergeMarksToTextNodes(newNode, activeMarks);
		}

		if (!handleNodesPaste(clipboardData, view, newNode)) {
			const pasteSlice = handleOthers(view, newNode);
			if (pasteSlice) insertSlice(view.state.tr, view, pasteSlice);
		}
		landed = true;
		reportMissingFiles(pasted.copied, fromElsewhere);
	} catch (e) {
		void sendBug(e instanceof Error ? e : new Error(String(e)));
	} finally {
		finishPendingPaste(view, pending);
		// Not every copy lands: a code block takes only the text, a smaller cell selection clips the table.
		for (const file of getUnusedCopies(pasted, landed ? view.state.doc : undefined))
			void resourceService.deleteResource(file);
	}
};

export const paste = (props: PasteProps) => {
	const { view, event, apiUrlCreator, resourceService, catalogProps, origin } = props;
	const { tr } = view.state;

	const gramaxText = readGramaxClipboard(event.clipboardData);
	if (gramaxText.length === 0) return false;

	try {
		const nodes = [];
		const data: GramaxClipboardData = JSON.parse(gramaxText);
		// From another workspace the file cannot be looked up: a lone image is pasted from its own bytes.
		const ownType = !!event.clipboardData.getData("text/gramax");
		if (!ownType && event.clipboardData.files.length && !isSameClipboardOrigin(data.source?.origin, origin))
			return false;

		for (let index = 0; index < data.data.length; index++) {
			const jsonNode = data.data[index];
			nodes.push(Node.fromJSON(view.state.schema.nodes?.[jsonNode.type].schema, jsonNode));
		}

		const node = view.state.schema.nodes.doc.create(null, nodes);
		void createNodes({
			node,
			event,
			view,
			apiUrlCreator,
			tr,
			resourceService,
			catalogProps,
			origin,
			copyData: data,
		});
		return true;
	} catch {
		return false;
	}
};
