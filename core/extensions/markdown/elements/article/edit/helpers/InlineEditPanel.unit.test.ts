import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import { render } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { CellSelection } from "prosemirror-tables";
import { createElement } from "react";
import InlineEditPanel from "./InlineEditPanel";

const mockInlineMenuGroup = jest.fn((_props: { buttons?: Record<string, boolean> }) => null);

jest.mock("@ext/markdown/core/edit/components/Menu/Groups/Inline", () => (props) => mockInlineMenuGroup(props));
jest.mock("@ext/markdown/core/edit/components/Menu/Groups/List", () => () => null);
jest.mock("@ext/markdown/core/edit/components/Menu/Groups/Table", () => () => null);
jest.mock("@ext/markdown/core/edit/components/Menu/Groups/TableAggregation", () => () => null);
jest.mock("@ext/markdown/core/edit/components/Menu/Groups/Text", () => () => null);
jest.mock("@ext/markdown/elements/file/edit/components/FileMenu", () => () => null);
jest.mock("@ui-kit/GlassToolbar", () => ({
	GlassToolbar: (props) => props.children,
	GlassToolbarSeparator: () => null,
}));
jest.mock("@ui-kit/Providers", () => ({ ComponentVariantProvider: (props) => props.children }));

describe("InlineEditPanel", () => {
	test.each([null, { isDestroyed: true }])("does not read an unavailable editor's state: %p", (editor) => {
		const readState = jest.fn(() => {
			throw new Error("Editor state is unavailable");
		});
		if (editor) Object.defineProperty(editor, "state", { get: readState });
		const { container } = render(
			createElement(InlineEditPanel, {
				editor: editor as Editor,
				isInTable: false,
				isCellSelection: false,
			}),
		);
		expect(container.childElementCount).toBe(0);
		expect(readState).not.toHaveBeenCalled();
	});

	test("selected table cells can be discussed in chat and nothing else of the inline group", () => {
		const cell = (text: string) => ({
			type: "tableCell",
			content: [{ type: "paragraph", content: [{ type: "text", text }] }],
		});
		const editor = new Editor({
			element: document.createElement("div"),
			content: {
				type: "doc",
				content: [{ type: "table", content: [{ type: "tableRow", content: [cell("a"), cell("b")] }] }],
			},
			extensions: [...getExtensions(), Document],
		});
		const cells: number[] = [];
		editor.state.doc.descendants((node, pos) => {
			if (node.type.name === "tableCell") cells.push(pos);
		});
		editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, cells[0], cells[1])));

		render(createElement(InlineEditPanel, { editor, isInTable: true, isCellSelection: true }));

		const { buttons } = mockInlineMenuGroup.mock.lastCall[0];
		expect(Object.keys(buttons).filter((name) => buttons[name] !== false)).toEqual(["discuss"]);
		editor.destroy();
	});
});
