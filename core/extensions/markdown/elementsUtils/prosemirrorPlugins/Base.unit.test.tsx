import Base from "@ext/markdown/elementsUtils/prosemirrorPlugins/Base";
import type { Editor } from "@tiptap/core";
import type { EditorView } from "prosemirror-view";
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

class Tooltip extends Base {
	update() {}

	protected _setTooltipPosition() {}
}

const createTooltip = () => {
	const parent = document.createElement("div");
	const dom = document.createElement("div");
	parent.appendChild(dom);
	const tooltip = new Tooltip({ dom } as unknown as EditorView, {} as Editor);
	return { tooltip, parent, root: mockRoots.at(-1) };
};

const microtask = () => Promise.resolve();

describe("Base tooltip", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	test("destroy unmounts the root after a microtask and removes the tooltip", async () => {
		const { tooltip, parent, root } = createTooltip();

		tooltip.destroy();

		expect(parent.children).toHaveLength(1);
		expect(root.unmount).not.toHaveBeenCalled();
		await microtask();
		expect(root.unmount).toHaveBeenCalledTimes(1);
		expect(console.error).not.toHaveBeenCalled();
	});

	test("a second destroy does nothing", async () => {
		const { tooltip, root } = createTooltip();

		tooltip.destroy();
		tooltip.destroy();
		await microtask();

		expect(root.unmount).toHaveBeenCalledTimes(1);
		expect(console.error).not.toHaveBeenCalled();
	});
});
