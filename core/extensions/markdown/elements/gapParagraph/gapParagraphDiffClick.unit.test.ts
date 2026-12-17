import { gapParagraph } from "@ext/markdown/elements/gapParagraph/utils";
import { Schema } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

const schema = new Schema({
	nodes: {
		doc: { content: "paragraph block+" },
		paragraph: { group: "block", content: "inline*" },
		fragment: { group: "block", attrs: { id: { default: null } } },
		text: { group: "inline" },
	},
});

describe("gapParagraph clicks on deleted diff widgets", () => {
	test.each([
		"diff-deleted-block",
		"diff-deleted-marker",
		"diff-deleted-hit",
		"diff-column-marker",
		"diff-deleted-restore",
		"diff-deleted-cell",
		"diff-column-restore",
		"diff-deleted-column-slot",
	])("ignores handleClick inside .%s including Text node targets", (className) => {
		const doc = schema.nodeFromJSON({
			type: "doc",
			content: [
				{ type: "paragraph", content: [{ type: "text", text: "Title" }] },
				{ type: "fragment", attrs: { id: "a" } },
				{ type: "fragment", attrs: { id: "b" } },
			],
		});
		const plugin = gapParagraph();
		const state = EditorState.create({ doc, plugins: [plugin] });
		const dispatch = jest.fn();
		const wrapper = document.createElement("div");
		wrapper.className = className;
		const inner = document.createElement("span");
		const textNode = document.createTextNode("deleted");
		inner.appendChild(textNode);
		wrapper.appendChild(inner);

		const view = { editable: true, state, dispatch } as unknown as EditorView;
		const pos = doc.child(0).nodeSize + doc.child(1).nodeSize;

		expect(
			plugin.props.handleClick?.call(plugin, view, pos, {
				target: inner,
				clientX: 0,
				clientY: 0,
			} as unknown as MouseEvent),
		).toBe(false);
		expect(
			plugin.props.handleClick?.call(plugin, view, pos, {
				target: textNode,
				clientX: 0,
				clientY: 0,
			} as unknown as MouseEvent),
		).toBe(false);
		expect(dispatch).not.toHaveBeenCalled();
	});

	test("ignores nativeClick on a table inside a deleted diff block", () => {
		const doc = schema.nodeFromJSON({
			type: "doc",
			content: [
				{ type: "paragraph", content: [{ type: "text", text: "Title" }] },
				{ type: "fragment", attrs: { id: "a" } },
			],
		});
		const plugin = gapParagraph();
		const state = EditorState.create({ doc, plugins: [plugin] });
		const dispatch = jest.fn();
		const posAtCoords = jest.fn();
		const wrapper = document.createElement("div");
		wrapper.className = "diff-deleted-block";
		const table = document.createElement("table");
		wrapper.appendChild(table);

		const view = {
			editable: true,
			dom: document.createElement("div"),
			state,
			dispatch,
			posAtCoords,
		} as unknown as EditorView;

		const handled = plugin.props.handleDOMEvents?.click?.call(plugin, view, {
			target: table,
			clientX: 10,
			clientY: 10,
		} as unknown as MouseEvent);

		expect(handled).toBe(false);
		expect(posAtCoords).not.toHaveBeenCalled();
		expect(dispatch).not.toHaveBeenCalled();
	});
});
