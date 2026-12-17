import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import { copyCodeBlockFragment } from "@ext/markdown/elements/codeBlockLowlight/edit/logic/copyCodeBlockFragment";
import CopyArticles from "@ext/markdown/elements/copyArticles/copyArticles";
import { copy } from "@ext/markdown/elements/copyArticles/handlers/copy";
import {
	type CopyFragmentHandler,
	collectCopyFragmentHandlers,
} from "@ext/markdown/elements/copyArticles/handlers/copyFragmentHandler";
import { bulletList } from "@ext/markdown/elements/list/edit/models/bulletList/model/bulletListSchema";
import { copyListItemFragment } from "@ext/markdown/elements/list/edit/models/listItem/logic/copyListItemFragment";
import { listItem } from "@ext/markdown/elements/list/edit/models/listItem/model/listItemSchema";
import { copyNoteFragment } from "@ext/markdown/elements/note/edit/logic/copyNoteFragment";
import note from "@ext/markdown/elements/note/edit/model/noteSchema";
import noteTitle from "@ext/markdown/elements/note/edit/model/noteTitleSchema";
import { NoteType } from "@ext/markdown/elements/note/render/component/Note";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { copyTableFragment } from "@ext/markdown/elements/table/edit/logic/copyTableFragment";
import { EditorContextExtension, setEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import { Editor, Extension, Node as TiptapNode } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { Fragment, type Node as PMNode, Schema } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { EditorView } from "@tiptap/pm/view";
import { CellSelection } from "prosemirror-tables";

// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));

const mockDomSelection = (root: globalThis.Node) => {
	const range = document.createRange();
	range.selectNodeContents(root);
	jest.spyOn(window, "getSelection").mockReturnValue({ getRangeAt: () => range } as unknown as Selection);
};

const createClipboardEvent = (type: "copy" | "cut") => {
	const clipboard = new Map<string, string>();
	const event = new Event(type, { bubbles: true, cancelable: true }) as ClipboardEvent;
	Object.defineProperty(event, "clipboardData", {
		value: { setData: (mime: string, value: string) => clipboard.set(mime, value) },
	});
	return { event, clipboard };
};

const textPos = (root: PMNode, needle: string): number => {
	let found = -1;
	root.descendants((node, pos) => {
		if (found !== -1 || !node.isText || !node.text) return;
		const idx = node.text.indexOf(needle);
		if (idx !== -1) found = pos + idx;
	});
	if (found === -1) throw new Error(`Text not found in doc: ${needle}`);
	return found;
};

describe("collectCopyFragmentHandlers", () => {
	let editor: Editor | null = null;

	afterEach(() => {
		editor?.destroy();
		editor = null;
		jest.restoreAllMocks();
	});

	test("collects handlers in priority order across Node, Extension, .extend() and .configure(), skipping nulls", () => {
		const calls: string[] = [];

		const LowPriorityExt = Extension.create({
			name: "lowPriorityCopy",
			priority: 50,
			addCopyFragmentHandler() {
				return () => {
					calls.push("low");
					return null;
				};
			},
		});

		const ConfiguredNode = TiptapNode.create({
			name: "configuredCopyNode",
			group: "block",
			content: "text*",
			addOptions() {
				return { enabled: true };
			},
			addCopyFragmentHandler() {
				if (!this.options.enabled) return null;
				return () => {
					calls.push("configured");
					return null;
				};
			},
		})
			.extend({ priority: 300 })
			.configure({ enabled: true });

		const DisabledExt = Extension.create({
			name: "disabledCopyExt",
			addCopyFragmentHandler() {
				return null;
			},
		});

		const HighPriorityExt = Extension.create({
			name: "highPriorityCopy",
			priority: 500,
			addCopyFragmentHandler() {
				return () => {
					calls.push("high");
					return null;
				};
			},
		});

		editor = new Editor({
			element: document.createElement("div"),
			content: "<p>Hello</p>",
			extensions: [Document, Paragraph, Text, LowPriorityExt, ConfiguredNode, DisabledExt, HighPriorityExt],
		});

		const handlers = collectCopyFragmentHandlers(editor);
		expect(handlers).toHaveLength(3);

		const ctx = {
			view: editor.view,
			slice: editor.state.doc.slice(1, 3),
			plainText: "He",
		};
		for (const handler of handlers) handler(ctx);
		expect(calls).toEqual(["high", "configured", "low"]);
	});

	test("CopyArticles collects extension handlers and passes them on copy and cut DOM events", () => {
		const CustomCopyExt = Extension.create({
			name: "customCopyExt",
			addCopyFragmentHandler() {
				return ({ view }) => ({
					fragment: Fragment.from(
						view.state.schema.nodes.paragraph.create(null, view.state.schema.text("CUSTOM")),
					),
					plainText: "CUSTOM_PLAIN",
					deleteRange: { from: 1, to: view.state.doc.content.size - 1 },
				});
			},
		});

		editor = new Editor({
			element: document.createElement("div"),
			content: "<p>Title</p><p>Body text</p>",
			extensions: [Document, Paragraph, Text, EditorContextExtension, CopyArticles, CustomCopyExt],
		});
		setEditorContext(editor, {
			articleProps: { logicPath: "test/article" } as never,
			resourceService: { getBuffer: () => null } as never,
		});
		editor.commands.setTextSelection({ from: 8, to: 12 });
		mockDomSelection(editor.view.dom);

		const copyEv = createClipboardEvent("copy");
		editor.view.dom.dispatchEvent(copyEv.event);
		expect(copyEv.clipboard.get("text/plain")).toBe("CUSTOM_PLAIN");
		expect(JSON.parse(copyEv.clipboard.get("text/gramax")!).data).toEqual([
			{ type: "paragraph", content: [{ type: "text", text: "CUSTOM" }] },
		]);

		const cutEv = createClipboardEvent("cut");
		editor.view.dom.dispatchEvent(cutEv.event);
		expect(cutEv.clipboard.get("text/plain")).toBe("CUSTOM_PLAIN");
		expect(editor.state.doc.textContent).toBe("");
	});

	test("collects handlers registered by built-in code_block, listItem, note, and table extensions", () => {
		editor = new Editor({
			element: document.createElement("div"),
			content: "<p>Title</p><p>Body</p>",
			extensions: [...getExtensions(), Document, CopyArticles],
		});

		expect(collectCopyFragmentHandlers(editor)).toEqual([
			copyCodeBlockFragment,
			copyListItemFragment,
			copyNoteFragment,
			copyTableFragment,
		]);
	});
});

describe("copy fragment handler pipeline", () => {
	const schema = new Schema({
		nodes: {
			doc: { content: "block+" },
			heading: { group: "block", content: "inline*", toDOM: () => ["h1", 0] },
			paragraph: { group: "block listItemContent", content: "inline*", toDOM: () => ["p", 0] },
			code_block: {
				group: "block",
				content: "text*",
				code: true,
				marks: "",
				attrs: { language: { default: null } },
				toDOM: () => ["pre", ["code", 0]],
			},
			bulletList: { ...bulletList, toDOM: () => ["ul", 0] },
			listItem: { ...listItem, toDOM: () => ["li", 0] },
			note: {
				...note,
				toDOM: (node: PMNode) => [
					"note-react-component",
					{ type: node.attrs.type, collapsed: String(node.attrs.collapsed) },
					0,
				],
			},
			noteTitle: {
				...noteTitle,
				toDOM: () => ["note-title", { class: "note-title" }, 0],
			},
			table: { group: "block", content: "tableRow+", tableRole: "table", toDOM: () => ["table", ["tbody", 0]] },
			tableRow: { content: "tableCell+", tableRole: "row", toDOM: () => ["tr", 0] },
			tableCell: {
				content: "block+",
				tableRole: "cell",
				attrs: { colspan: { default: 1 }, rowspan: { default: 1 } },
				toDOM: () => ["td", 0],
			},
			text: { group: "inline" },
		},
		marks: {},
	});

	const {
		doc,
		heading,
		paragraph,
		code_block: codeBlock,
		bulletList: ul,
		listItem: li,
		note: noteNode,
		noteTitle: titleNode,
		table,
		tableRow,
		tableCell,
	} = schema.nodes;

	const allHandlers: CopyFragmentHandler[] = [
		copyCodeBlockFragment,
		copyTableFragment,
		copyListItemFragment,
		copyNoteFragment,
	];

	let view: EditorView | null = null;

	afterEach(() => {
		view?.destroy();
		view = null;
		jest.restoreAllMocks();
	});

	const mountView = (documentNode: PMNode) => {
		const container = document.createElement("div");
		view = new EditorView(container, { state: EditorState.create({ doc: documentNode }) });
		mockDomSelection(container);
		return view;
	};

	const runCopy = (
		editorView: EditorView,
		from: number,
		to: number,
		fragmentHandlers: readonly CopyFragmentHandler[] = allHandlers,
		cut = false,
	) => {
		editorView.dispatch(editorView.state.tr.setSelection(TextSelection.create(editorView.state.doc, from, to)));
		const clipboard = new Map<string, string>();
		copy(
			editorView,
			{ clipboardData: { setData: (type: string, value: string) => clipboard.set(type, value) } } as never,
			{ logicPath: "test/article" } as never,
			{ getBuffer: () => null } as never,
			{ cut, fragmentHandlers },
		);
		return clipboard;
	};

	test("first matching handler wins and stops later handlers", () => {
		const documentNode = doc.create(null, [
			heading.create(null, schema.text("Article")),
			paragraph.create(null, schema.text("Hello world")),
		]);
		const editorView = mountView(documentNode);
		const skipped = jest.fn(() => null);
		const winner: CopyFragmentHandler = ({ view: v }) => ({
			fragment: Fragment.from(v.state.schema.nodes.paragraph.create(null, v.state.schema.text("Winner"))),
			plainText: "Winner",
		});

		const clipboard = runCopy(
			editorView,
			textPos(documentNode, "Hello"),
			textPos(documentNode, "world") + "world".length,
			[() => null, winner, skipped],
		);

		expect(skipped).not.toHaveBeenCalled();
		expect(clipboard.get("text/plain")).toBe("Winner");
		expect(JSON.parse(clipboard.get("text/gramax")!).data).toEqual([
			{ type: "paragraph", content: [{ type: "text", text: "Winner" }] },
		]);
	});

	test("copyCodeBlockFragment wraps in-node code selection and ignores cross-node selection", () => {
		const documentNode = doc.create(null, [
			heading.create(null, schema.text("Article")),
			codeBlock.create({ language: "ts" }, schema.text("const a = 1;\nconst b = 2;")),
			paragraph.create(null, schema.text("After")),
		]);
		const editorView = mountView(documentNode);

		const inCode = runCopy(
			editorView,
			textPos(documentNode, "const a"),
			textPos(documentNode, "const b = 2;") + "const b = 2;".length,
		);
		const inCodeData = JSON.parse(inCode.get("text/gramax")!).data;
		expect(inCodeData).toEqual([
			{
				type: "code_block",
				attrs: { language: "ts" },
				content: [{ type: "text", text: "const a = 1;\nconst b = 2;" }],
			},
		]);

		const crossNode = runCopy(
			editorView,
			textPos(documentNode, "const b"),
			textPos(documentNode, "After") + "After".length,
		);
		const crossNodeData = JSON.parse(crossNode.get("text/gramax")!).data;
		expect(crossNodeData).toHaveLength(2);
		expect(crossNodeData[1].type).toBe("paragraph");
	});

	test("copyTableFragment wraps multi-cell selection in table with TSV plain text and ignores single-cell text", () => {
		const documentNode = doc.create(null, [
			heading.create(null, schema.text("Article")),
			table.create(null, [
				tableRow.create(null, [
					tableCell.create(null, paragraph.create(null, schema.text("A1"))),
					tableCell.create(null, paragraph.create(null, schema.text("B1"))),
				]),
				tableRow.create(null, [
					tableCell.create(null, paragraph.create(null, schema.text("A2"))),
					tableCell.create(null, paragraph.create(null, schema.text("B2"))),
				]),
			]),
		]);
		const editorView = mountView(documentNode);

		const tablePos = documentNode.firstChild.nodeSize;
		const tableNode = documentNode.nodeAt(tablePos);
		const firstCell = tablePos + 2;
		const lastCell = tablePos + 1 + tableNode.content.size - tableNode.lastChild.lastChild.nodeSize - 1;
		editorView.dispatch(editorView.state.tr.setSelection(CellSelection.create(documentNode, firstCell, lastCell)));

		const multiClip = new Map<string, string>();
		copy(
			editorView,
			{ clipboardData: { setData: (type: string, value: string) => multiClip.set(type, value) } } as never,
			{ logicPath: "test/article" } as never,
			{ getBuffer: () => null } as never,
			{ fragmentHandlers: allHandlers },
		);
		expect(multiClip.get("text/plain")).toBe("A1\tB1\nA2\tB2");
		expect(JSON.parse(multiClip.get("text/gramax")!).data[0].type).toBe("table");

		const singleCell = runCopy(editorView, textPos(documentNode, "A1"), textPos(documentNode, "A1") + 2);
		const singleCellData = JSON.parse(singleCell.get("text/gramax")!).data;
		expect(singleCellData[0].type).toBe("text");
	});

	test("copyListItemFragment wraps selected list items in parent list and supplies deleteRange on cut", () => {
		const documentNode = doc.create(null, [
			heading.create(null, schema.text("Article")),
			ul.create(null, [
				li.create(null, paragraph.create(null, schema.text("First"))),
				li.create(null, paragraph.create(null, schema.text("Second"))),
				li.create(null, paragraph.create(null, schema.text("Third"))),
			]),
		]);
		const editorView = mountView(documentNode);

		const copied = runCopy(
			editorView,
			textPos(documentNode, "First"),
			textPos(documentNode, "Second") + "Second".length,
		);
		const copiedData = JSON.parse(copied.get("text/gramax")!).data;
		expect(copiedData).toHaveLength(1);
		expect(copiedData[0].type).toBe("bulletList");
		expect(copiedData[0].content).toHaveLength(2);

		runCopy(
			editorView,
			textPos(documentNode, "First"),
			textPos(documentNode, "Second") + "Second".length,
			allHandlers,
			true,
		);
		expect(editorView.state.doc.textContent).toBe("ArticleThird");
	});

	test("copyNoteFragment preserves note type and attributes from title to body, nested and in lists, and ignores title-only/body-only", () => {
		const documentNode = doc.create(null, [
			heading.create(null, schema.text("Article")),
			noteNode.create({ type: NoteType.danger, title: "", collapsed: true }, [
				titleNode.create(null, schema.text("Warning")),
				paragraph.create(null, schema.text("First")),
				paragraph.create(null, schema.text("Second")),
			]),
			noteNode.create({ type: NoteType.info, title: "", collapsed: false }, [
				titleNode.create(null, schema.text("Outer")),
				noteNode.create({ type: NoteType.tip, title: "", collapsed: true }, [
					titleNode.create(null, schema.text("Inner")),
					paragraph.create(null, schema.text("Inner text")),
				]),
			]),
			ul.create(null, [
				li.create(null, [
					paragraph.create(null, schema.text("Item")),
					noteNode.create({ type: NoteType.lab, title: "", collapsed: false }, [
						titleNode.create(null, schema.text("ListNote")),
						paragraph.create(null, schema.text("List body")),
					]),
				]),
			]),
			noteNode.create({ type: NoteType.tip, title: "", collapsed: false }, [
				paragraph.create(null, schema.text("Titleless body")),
			]),
		]);
		const editorView = mountView(documentNode);

		// Backward selection from end of body to start of title
		const backwardClip = runCopy(
			editorView,
			textPos(documentNode, "Second") + "Second".length,
			textPos(documentNode, "Warning"),
		);
		const backwardData = JSON.parse(backwardClip.get("text/gramax")!).data;
		expect(backwardData).toHaveLength(1);
		expect(backwardData[0].type).toBe("note");
		expect(backwardData[0].attrs).toMatchObject({ type: NoteType.danger, collapsed: true });

		// Nested note preserves inner attrs
		const innerClip = runCopy(
			editorView,
			textPos(documentNode, "Inner"),
			textPos(documentNode, "Inner text") + "Inner text".length,
		);
		const innerData = JSON.parse(innerClip.get("text/gramax")!).data;
		expect(innerData).toHaveLength(1);
		expect(innerData[0].type).toBe("note");
		expect(innerData[0].attrs).toMatchObject({ type: NoteType.tip, collapsed: true });

		// Note inside list preserves note attrs
		const listNoteClip = runCopy(
			editorView,
			textPos(documentNode, "ListNote"),
			textPos(documentNode, "List body") + "List body".length,
		);
		const listNoteData = JSON.parse(listNoteClip.get("text/gramax")!).data;
		expect(listNoteData).toHaveLength(1);
		expect(listNoteData[0].type).toBe("note");
		expect(listNoteData[0].attrs).toMatchObject({ type: NoteType.lab, collapsed: false });

		// Title-only, body-only, and titleless note are not wrapped in note
		const titleOnlyData = JSON.parse(
			runCopy(
				editorView,
				textPos(documentNode, "Warning"),
				textPos(documentNode, "Warning") + "Warning".length,
			).get("text/gramax")!,
		).data;
		expect(titleOnlyData.some((n: { type: string }) => n.type === "note" || n.type === "noteTitle")).toBe(false);

		const bodyOnlyData = JSON.parse(
			runCopy(editorView, textPos(documentNode, "First"), textPos(documentNode, "Second") + "Second".length).get(
				"text/gramax",
			)!,
		).data;
		expect(bodyOnlyData.map((n: { type: string }) => n.type)).toEqual(["paragraph", "paragraph"]);

		// Titleless note is not wrapped in note
		const titlelessData = JSON.parse(
			runCopy(
				editorView,
				textPos(documentNode, "Titleless body"),
				textPos(documentNode, "Titleless body") + "Titleless body".length,
			).get("text/gramax")!,
		).data;
		expect(titlelessData.some((n: { type: string }) => n.type === "note")).toBe(false);

		// Cut preserves note type and attributes
		const cutClip = runCopy(
			editorView,
			textPos(documentNode, "Warning"),
			textPos(documentNode, "Second") + "Second".length,
			allHandlers,
			true,
		);
		const cutData = JSON.parse(cutClip.get("text/gramax")!).data;
		expect(cutData).toHaveLength(1);
		expect(cutData[0].type).toBe("note");
		expect(cutData[0].attrs).toMatchObject({ type: NoteType.danger, collapsed: true });
	});
});
