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
		image: { group: "block", atom: true },
		note: { group: "block", content: "block+" },
		code_block: { group: "block", content: "text*", code: true },
	},
});

describe("useShouldShowInlineToolbar", () => {
	test.each(["image", "note"])("shows %s actions only while its node view is registered", (type) => {
		const content = type === "note" ? schema.node("paragraph", null, schema.text("Note")) : undefined;
		const doc = schema.node("doc", null, schema.node(type, null, content));
		const selection = type === "note" ? TextSelection.create(doc, 2) : NodeSelection.create(doc, 0);
		const editor = { state: EditorState.create({ doc, selection }), isEditable: true } as Editor;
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
		const editor = { state: EditorState.create({ doc, selection }), isEditable: true } as Editor;
		const { result } = renderHook(useShouldShowInlineToolbar);
		expect(result.current({ editor })).toBe(expected);
	});
	test.each(["cursor", "node"])("preserves registered code block actions for %s", (kind) => {
		const doc = schema.node("doc", null, schema.node("code_block", null, schema.text("code")));
		const selection = kind === "cursor" ? TextSelection.create(doc, 2) : NodeSelection.create(doc, 0);
		const editor = { state: EditorState.create({ doc, selection }), isEditable: true } as Editor;
		const { result } = renderHook(useShouldShowInlineToolbar);
		expect(result.current({ editor })).toBe(false);
		getBlockToolbarRegistry(editor).set(Symbol("code"), { getPos: () => 0, actions: "Copy code" });
		expect(result.current({ editor })).toBe(true);
	});
});
