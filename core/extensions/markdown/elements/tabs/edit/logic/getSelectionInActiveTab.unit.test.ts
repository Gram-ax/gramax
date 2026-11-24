import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import getSelectionInActiveTab from "@ext/markdown/elements/tabs/edit/logic/getSelectionInActiveTab";
import { EditorState, TextSelection } from "@tiptap/pm/state";

const schema = getSchema();

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

const doc = schema.nodeFromJSON({
	type: "doc",
	content: [
		paragraph("before"),
		{
			type: "tabs",
			attrs: {
				childAttrs: [
					{ name: "First", idx: 0 },
					{ name: "Second", idx: 1 },
				],
			},
			content: [
				{ type: "tab", attrs: { name: "First", idx: 0 }, content: [paragraph("first")] },
				{ type: "tab", attrs: { name: "Second", idx: 1 }, content: [paragraph("second")] },
			],
		},
	],
});

const tabsPos = doc.child(0).nodeSize;

const findText = (text: string) => {
	let found = -1;
	doc.descendants((node, pos) => {
		if (node.isText && node.text === text) found = pos;
	});
	return found;
};

const stateWithCaretAt = (pos: number) => EditorState.create({ doc, selection: TextSelection.create(doc, pos) });

describe("getSelectionInActiveTab", () => {
	test("moves a caret left in a hidden tab to the start of the active tab", () => {
		const state = stateWithCaretAt(findText("first") + 2);

		const selection = getSelectionInActiveTab(state, tabsPos, 1);

		expect(selection?.from).toBe(findText("second"));
	});

	test("keeps a caret that is already in the active tab", () => {
		const state = stateWithCaretAt(findText("second") + 2);

		expect(getSelectionInActiveTab(state, tabsPos, 1)).toBeNull();
	});

	test("keeps a caret outside the tabs block", () => {
		const state = stateWithCaretAt(findText("before") + 2);

		expect(getSelectionInActiveTab(state, tabsPos, 1)).toBeNull();
	});
});
