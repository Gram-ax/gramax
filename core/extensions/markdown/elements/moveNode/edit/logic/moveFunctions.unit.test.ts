import getMoveNode from "@ext/markdown/elements/moveNode/edit/logic/moveFunctions";
import type { Editor, JSONContent } from "@tiptap/core";
import { Schema } from "prosemirror-model";
import { EditorState, NodeSelection, TextSelection } from "prosemirror-state";

const titledSchema = new Schema({
	nodes: {
		doc: { content: "paragraph block+" },
		paragraph: { group: "block", content: "inline*" },
		blockquote: { group: "block", content: "block+" },
		fragment: { group: "block", attrs: { id: { default: null } } },
		bulletList: { group: "block", content: "listItem+" },
		listItem: { content: "paragraph block*" },
		hardBreak: { group: "inline", inline: true, selectable: true },
		text: { group: "inline" },
	},
	marks: {
		file: {
			inclusive: false,
			attrs: { href: { default: null }, resourcePath: { default: null } },
		},
	},
});

const makeEditor = (content: JSONContent[]) => {
	const doc = titledSchema.nodeFromJSON({ type: "doc", content });
	let state = EditorState.create({ doc });
	const editor = {
		get state() {
			return state;
		},
		view: {
			dispatch(tr: ReturnType<EditorState["tr"]["insertText"]>) {
				state = state.apply(tr);
			},
		},
	} as unknown as Editor;

	const childStart = (index: number) => {
		let pos = 0;
		for (let i = 0; i < index; i++) pos += state.doc.child(i).nodeSize;
		return pos;
	};

	const setCaretAtChildEnd = (index: number) => {
		const start = childStart(index);
		const end = start + state.doc.child(index).nodeSize - 1;
		state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, end)));
	};

	const setNodeSelection = (index: number) => {
		state = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, childStart(index))));
	};

	const move = (key: "Mod-ArrowUp" | "Mod-ArrowDown") => {
		getMoveNode(key).rules[0]({ editor } as never);
	};

	const order = () =>
		(state.doc.toJSON().content as JSONContent[]).map(
			(node) => `${node.type}:${node.content?.[0]?.text ?? node.attrs?.id ?? ""}`,
		);

	return { editor, getState: () => state, setCaretAtChildEnd, setNodeSelection, move, order };
};

const p = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const fileP = (text: string): JSONContent => ({
	type: "paragraph",
	content: [{ type: "text", marks: [{ type: "file", attrs: { href: "/f", resourcePath: "a.png" } }], text }],
});
const frag = (id: string): JSONContent => ({ type: "fragment", attrs: { id } });

describe("moveFunctions in titled documents", () => {
	test("keeps the first body paragraph below the title on Mod-ArrowUp", () => {
		const harness = makeEditor([p("Title"), fileP("Open PNG"), p("Body"), frag("drawing")]);
		harness.setCaretAtChildEnd(1);

		harness.move("Mod-ArrowUp");

		expect(harness.order()).toEqual([
			"paragraph:Title",
			"paragraph:Open PNG",
			"paragraph:Body",
			"fragment:drawing",
		]);
	});

	test("keeps the title pinned at the top on Mod-ArrowDown", () => {
		const harness = makeEditor([p("Title"), p("Body"), frag("drawing")]);
		harness.setCaretAtChildEnd(0);

		harness.move("Mod-ArrowDown");

		expect(harness.order()).toEqual(["paragraph:Title", "paragraph:Body", "fragment:drawing"]);
	});

	test("keeps a top-level list item from detaching above the title on Mod-ArrowUp", () => {
		const list: JSONContent = {
			type: "bulletList",
			content: [{ type: "listItem", content: [p("Item")] }],
		};
		const harness = makeEditor([p("Title"), list, p("After")]);
		const titleEnd = harness.getState().doc.child(0).nodeSize;
		const listItemTextEnd = titleEnd + 1 + 1 + 1 + "Item".length;
		harness.editor.view.dispatch(
			harness.getState().tr.setSelection(TextSelection.create(harness.getState().doc, listItemTextEnd)),
		);

		harness.move("Mod-ArrowUp");

		expect(harness.order().slice(0, 2)).toEqual(["paragraph:Title", "bulletList:"]);
	});

	test("moves a file-link paragraph down past a fragment and keeps the caret in the paragraph", () => {
		const harness = makeEditor([p("Title"), p("Body"), fileP("Open PNG"), frag("drawing")]);
		harness.setCaretAtChildEnd(2);

		harness.move("Mod-ArrowDown");

		expect(harness.order()).toEqual([
			"paragraph:Title",
			"paragraph:Body",
			"fragment:drawing",
			"paragraph:Open PNG",
		]);
		expect(harness.getState().selection.$from.parent.textContent).toBe("Open PNG");
	});

	test("moves a node-selected fragment up and keeps the NodeSelection", () => {
		const harness = makeEditor([p("Title"), p("Body"), frag("drawing")]);
		harness.setNodeSelection(2);

		harness.move("Mod-ArrowUp");

		expect(harness.order()).toEqual(["paragraph:Title", "fragment:drawing", "paragraph:Body"]);
		expect(harness.getState().selection).toBeInstanceOf(NodeSelection);
		expect((harness.getState().selection as NodeSelection).node.attrs.id).toBe("drawing");
	});

	test("keeps TextSelection when moving a container block whose caret sits before an inline atom", () => {
		const quote: JSONContent = {
			type: "blockquote",
			content: [
				{
					type: "paragraph",
					content: [{ type: "text", text: "A" }, { type: "hardBreak" }, { type: "text", text: "B" }],
				},
			],
		};
		const harness = makeEditor([p("Title"), p("Before"), quote]);
		const quoteStart = harness.getState().doc.child(0).nodeSize + harness.getState().doc.child(1).nodeSize;
		const beforeHardBreak = quoteStart + 1 + 1 + 1;
		harness.editor.view.dispatch(
			harness.getState().tr.setSelection(TextSelection.create(harness.getState().doc, beforeHardBreak)),
		);

		harness.move("Mod-ArrowUp");

		expect(harness.order().map((entry) => entry.split(":")[0])).toEqual(["paragraph", "blockquote", "paragraph"]);
		expect(harness.getState().selection).toBeInstanceOf(TextSelection);
	});

	test("moves the targeted node when two top-level siblings share the same Node instance", () => {
		const sharedEmpty = titledSchema.nodes.paragraph.create();
		const doc = titledSchema.nodes.doc.create(null, [
			titledSchema.nodes.paragraph.create(null, titledSchema.text("Title")),
			sharedEmpty,
			titledSchema.nodes.paragraph.create(null, titledSchema.text("Middle")),
			sharedEmpty,
		]);
		let state = EditorState.create({ doc });
		const editor = {
			get state() {
				return state;
			},
			view: {
				dispatch(tr: ReturnType<EditorState["tr"]["insertText"]>) {
					state = state.apply(tr);
				},
			},
		} as unknown as Editor;

		const firstEmptyInside = doc.child(0).nodeSize + 1;
		state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, firstEmptyInside)));

		getMoveNode("Mod-ArrowDown").rules[0]({ editor } as never);

		expect((state.doc.toJSON().content as JSONContent[]).map((node) => node.content?.[0]?.text ?? "")).toEqual([
			"Title",
			"Middle",
			"",
			"",
		]);
	});

	test("moves the list item instead of swapping inner paragraphs on inline atom NodeSelection", () => {
		const list: JSONContent = {
			type: "bulletList",
			content: [
				{ type: "listItem", content: [p("First")] },
				{
					type: "listItem",
					content: [
						p("Second A"),
						{
							type: "paragraph",
							content: [{ type: "text", text: "X" }, { type: "hardBreak" }, { type: "text", text: "Y" }],
						},
					],
				},
			],
		};
		const harness = makeEditor([p("Title"), list]);
		const doc = harness.getState().doc;
		let hardBreakPos = -1;
		doc.descendants((node, pos) => {
			if (node.type.name === "hardBreak") hardBreakPos = pos;
		});
		harness.editor.view.dispatch(
			harness.getState().tr.setSelection(NodeSelection.create(harness.getState().doc, hardBreakPos)),
		);

		harness.move("Mod-ArrowUp");

		const items = (harness.getState().doc.child(1).toJSON().content as JSONContent[]).map(
			(item) => item.content?.[0]?.content?.[0]?.text,
		);
		expect(items).toEqual(["Second A", "First"]);
	});

	test("moves a list item with a selected block atom inside a nested container without violating schema", () => {
		const list: JSONContent = {
			type: "bulletList",
			content: [
				{ type: "listItem", content: [p("First")] },
				{
					type: "listItem",
					content: [p("Second"), { type: "blockquote", content: [frag("nested")] }],
				},
			],
		};
		const harness = makeEditor([p("Title"), list]);
		let fragPos = -1;
		harness.getState().doc.descendants((node, pos) => {
			if (node.type.name === "fragment") fragPos = pos;
		});
		harness.editor.view.dispatch(
			harness.getState().tr.setSelection(NodeSelection.create(harness.getState().doc, fragPos)),
		);

		expect(() => harness.move("Mod-ArrowUp")).not.toThrow();
		const items = (harness.getState().doc.child(1).toJSON().content as JSONContent[]).map(
			(item) => item.content?.[0]?.content?.[0]?.text,
		);
		expect(items).toEqual(["Second", "First"]);
	});
});
