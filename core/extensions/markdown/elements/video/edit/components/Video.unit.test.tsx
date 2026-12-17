import { ArticleComponentResizer } from "@ext/article/Components/ArticleComponentResizer";
import { NodeViewContextableWrapper } from "@ext/markdown/core/element/NodeViewContextableWrapper";
import { useBlockToolbar } from "@ext/markdown/elements/article/edit/helpers/useBlockToolbar";
import EditVideo from "@ext/markdown/elements/video/edit/components/Video";
import usePlayerPointer from "@ext/markdown/elements/video/edit/logic/usePlayerPointer";
import { render } from "@testing-library/react";
import type { NodeViewProps } from "@tiptap/react";

jest.mock("@ext/markdown/elements/video/edit/logic/usePlayerPointer", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(() => ({})),
}));
jest.mock("@ext/markdown/elementsUtils/useIsNodeSelected", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => true,
}));
jest.mock("@ext/markdown/elements/video/edit/logic/useVideoBlock", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => ({ updateAttributes: jest.fn(), onSize: jest.fn() }),
}));
jest.mock("@ext/markdown/elements/article/edit/helpers/useBlockToolbar", () => ({ useBlockToolbar: jest.fn() }));
jest.mock("@ext/markdown/core/element/NodeViewContextableWrapper", () => ({
	NodeViewContextableWrapper: jest.fn(({ children }: { children: unknown }) => children),
}));
jest.mock("@ext/article/Components/ArticleComponentResizer", () => ({
	ArticleComponentResizer: jest.fn(({ children }: { children: unknown }) => children),
}));
jest.mock("@ext/markdown/elements/article/edit/helpers/BlockCaption", () => ({ BlockCaption: () => null }));
jest.mock("@ext/markdown/elements/video/render/components/Video", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

const makeProps = (attrs: Record<string, unknown> = {}) =>
	({
		editor: { isEditable: true },
		node: { attrs: { path: "./clip.mp4", ...attrs } },
		getPos: () => 0,
		selected: false,
	}) as unknown as NodeViewProps;

describe("EditVideo", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	test("hands the player the selection the frame shows, not the view's stale `selected`", () => {
		// a list item with the video was moved: the editor state selects the node, the view's flag stayed `false`
		render(<EditVideo {...makeProps()} />);

		expect(jest.mocked(usePlayerPointer)).toHaveBeenLastCalledWith(expect.objectContaining({ selected: true }));
	});

	test("enables float controls in the block toolbar", () => {
		render(<EditVideo {...makeProps()} />);

		expect(jest.mocked(useBlockToolbar)).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.anything(),
			expect.objectContaining({ float: true }),
		);
	});

	test.each([
		{ float: "left", expected: "left" },
		{ float: "right", expected: "right" },
		{ float: "center", expected: undefined },
		{ float: null, expected: null },
	])("passes data-float=$expected to the wrapper for float=$float", ({ float, expected }) => {
		render(<EditVideo {...makeProps({ float })} />);

		expect(jest.mocked(NodeViewContextableWrapper).mock.lastCall?.[0]).toEqual(
			expect.objectContaining({ "data-float": expected }),
		);
	});

	test("gives a floated vertical short video a concrete default scale and 9/16 ratio", () => {
		render(<EditVideo {...makeProps({ path: "https://www.youtube.com/shorts/abc123", float: "left" })} />);

		expect(jest.mocked(ArticleComponentResizer).mock.lastCall?.[0]).toEqual(
			expect.objectContaining({ defaultScale: "100%", aspectRatio: 9 / 16, float: "left" }),
		);
	});
});
