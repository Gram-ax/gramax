import { createLoadingDecoration } from "@ext/ai/logic/utils";
import { Schema } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { DecorationSet, EditorView } from "prosemirror-view";
import type { Root } from "react-dom/client";

const mockRoots: Root[] = [];

jest.mock("react-dom/client", () => {
	const actual = jest.requireActual("react-dom/client");
	return {
		...actual,
		createRoot: (container: Element) => {
			const root = actual.createRoot(container);
			jest.spyOn(root, "unmount");
			mockRoots.push(root);
			return root;
		},
	};
});

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "text*", toDOM: () => ["p", 0] },
		text: {},
	},
});

const createGeneratingView = () => {
	const paragraphs = ["Generating", "Transcribing"].map((text) => schema.node("paragraph", null, schema.text(text)));
	const doc = schema.node("doc", null, paragraphs);
	const decorations = [];
	doc.forEach((node, offset) => {
		decorations.push(...createLoadingDecoration(offset + 1, offset + node.nodeSize - 1, true, "Loading"));
	});
	const view = new EditorView(document.createElement("div"), {
		state: EditorState.create({ doc }),
		decorations: (state) => DecorationSet.create(state.doc, decorations),
	});
	return view;
};

const microtask = () => Promise.resolve();

describe("AI loading decoration", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockRoots.length = 0;
	});

	test("removing the decorations unmounts each loading root after a microtask", async () => {
		const view = createGeneratingView();
		expect(mockRoots).toHaveLength(2);

		view.setProps({ decorations: () => DecorationSet.empty });

		for (const root of mockRoots) expect(root.unmount).not.toHaveBeenCalled();
		await microtask();
		for (const root of mockRoots) expect(root.unmount).toHaveBeenCalledTimes(1);
		expect(console.error).not.toHaveBeenCalled();
	});

	test("destroying the view unmounts each loading root", async () => {
		const view = createGeneratingView();

		view.destroy();
		await microtask();

		expect(mockRoots).toHaveLength(2);
		for (const root of mockRoots) expect(root.unmount).toHaveBeenCalledTimes(1);
		expect(console.error).not.toHaveBeenCalled();
	});
});
