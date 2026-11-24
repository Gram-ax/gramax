import { getBlockToolbarRegistry } from "@ext/markdown/elements/article/edit/helpers/BlockToolbarRegistry";
import { renderHook } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { Schema } from "@tiptap/pm/model";
import { EditorState, NodeSelection, TextSelection } from "@tiptap/pm/state";
import { useShouldShowInlineToolbar } from "./useShouldShowInlineToolbar";

jest.mock("@core-ui/hooks/useMediaQuery", () => () => false);

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		text: { group: "inline" },
		paragraph: { group: "block", content: "inline*" },
		image: { group: "block", atom: true, attrs: { comment: { default: null } } },
		gallery: { group: "block", content: "image+", attrs: { comment: { default: null } } },
		note: { group: "block", content: "block+" },
		code_block: { group: "block", content: "text*", code: true },
	},
	marks: { file: { attrs: { resourcePath: {} } } },
});

describe("useShouldShowInlineToolbar", () => {
	test.each(["image", "note"])("shows %s actions only while its node view is registered", (type) => {
		const content = type === "note" ? schema.node("paragraph", null, schema.text("Note")) : undefined;
		const doc = schema.node("doc", null, schema.node(type, null, content));
		const selection = type === "note" ? TextSelection.create(doc, 2) : NodeSelection.create(doc, 0);
		const editor = {
			state: EditorState.create({ doc, selection }),
			isEditable: true,
			storage: {},
		} as unknown as Editor;
		const registry = getBlockToolbarRegistry(editor);
		const { result } = renderHook(useShouldShowInlineToolbar);
		const id = Symbol("node-view");
		let pos = 0;

		expect(result.current({ editor })).toBe(false);
		registry.set(id, { getPos: () => pos, actions: "Edit" });
		expect(result.current({ editor })).toBe(true);
		pos = 1;
		expect(result.current({ editor })).toBe(false);
		pos = 0;
		registry.delete(id);
		expect(result.current({ editor })).toBe(false);
	});
});

describe("code block toolbar compatibility", () => {
	test.each([
		["code_block", false],
		["paragraph", true],
	])("text selection in %s has toolbar visibility %s", (type, expected) => {
		const doc = schema.node("doc", null, [
			schema.node("paragraph", null, schema.text("Title")),
			schema.node(type as string, null, schema.text("code")),
		]);
		const selection = TextSelection.create(doc, 8, 10);
		const editor = {
			state: EditorState.create({ doc, selection }),
			isEditable: true,
			storage: {},
		} as unknown as Editor;
		const { result } = renderHook(useShouldShowInlineToolbar);
		expect(result.current({ editor })).toBe(expected);
	});
	test.each(["cursor", "node"])("preserves registered code block actions for %s", (kind) => {
		const doc = schema.node("doc", null, schema.node("code_block", null, schema.text("code")));
		const selection = kind === "cursor" ? TextSelection.create(doc, 2) : NodeSelection.create(doc, 0);
		const editor = {
			state: EditorState.create({ doc, selection }),
			isEditable: true,
			storage: {},
		} as unknown as Editor;
		const { result } = renderHook(useShouldShowInlineToolbar);
		expect(result.current({ editor })).toBe(false);
		getBlockToolbarRegistry(editor).set(Symbol("code"), { getPos: () => 0, actions: "Copy code" });
		expect(result.current({ editor })).toBe(true);
	});
});

const withComment = (state: EditorState, opened = true, present = true) =>
	({
		state,
		isEditable: true,
		storage: {
			comment: {
				openedComment: opened ? { id: "c1", position: { from: 1, to: 3 } } : null,
				positions: new Map(present ? [["c1", [{ from: 1, to: 3 }]]] : []),
			},
		},
	}) as unknown as Editor;

describe("comment visibility policy", () => {
	test.each([
		[null, false],
		["c1", true],
		["another", false],
	])("a selected image owned by %s has visibility %s", (id, expected) => {
		const doc = schema.node("doc", null, schema.node("image", { comment: { id } }));
		const editor = withComment(EditorState.create({ doc, selection: NodeSelection.create(doc, 0) }));
		getBlockToolbarRegistry(editor).set(Symbol("image"), { getPos: () => 0, actions: "Edit" });
		const { result } = renderHook(useShouldShowInlineToolbar);
		expect(result.current({ editor })).toBe(expected);
	});

	test.each([
		["c1", true],
		["another", false],
	])("a selected image in a gallery owned by %s has visibility %s", (id, expected) => {
		const doc = schema.node("doc", null, schema.node("gallery", { comment: { id } }, schema.node("image")));
		const editor = withComment(EditorState.create({ doc, selection: NodeSelection.create(doc, 1) }));
		getBlockToolbarRegistry(editor).set(Symbol("image"), { getPos: () => 1, actions: "Edit" });
		const { result } = renderHook(useShouldShowInlineToolbar);
		expect(result.current({ editor })).toBe(expected);
	});

	test.each([
		[true, true, false],
		[false, true, true],
		[true, false, true],
	])("file toolbar with opened=%s, present=%s has visibility %s", (opened, present, expected) => {
		const text = schema.text("File", [schema.marks.file.create({ resourcePath: "./a.pdf" })]);
		const doc = schema.node("doc", null, schema.node("paragraph", null, text));
		const editor = withComment(
			EditorState.create({ doc, selection: TextSelection.create(doc, 2) }),
			opened,
			present,
		);
		const { result } = renderHook(useShouldShowInlineToolbar);
		expect(result.current({ editor })).toBe(expected);
	});

	test("keeps text formatting available while another comment is open", () => {
		const doc = schema.node("doc", null, [
			schema.node("paragraph", null, schema.text("Title")),
			schema.node("paragraph", null, schema.text("Text")),
		]);
		const editor = withComment(EditorState.create({ doc, selection: TextSelection.create(doc, 8, 10) }));
		const { result } = renderHook(useShouldShowInlineToolbar);
		expect(result.current({ editor })).toBe(true);
	});
});
