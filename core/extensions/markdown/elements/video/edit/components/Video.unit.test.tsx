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
jest.mock("@ext/markdown/elements/article/edit/helpers/useBlockToolbar", () => ({ useBlockToolbar: () => {} }));
jest.mock("@ext/markdown/core/element/NodeViewContextableWrapper", () => ({
	NodeViewContextableWrapper: ({ children }: { children: unknown }) => children,
}));
jest.mock("@ext/article/Components/ArticleComponentResizer", () => ({
	ArticleComponentResizer: ({ children }: { children: unknown }) => children,
}));
jest.mock("@ext/markdown/elements/article/edit/helpers/BlockCaption", () => ({ BlockCaption: () => null }));
jest.mock("@ext/markdown/elements/video/render/components/Video", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

describe("EditVideo", () => {
	test("hands the player the selection the frame shows, not the view's stale `selected`", () => {
		// a list item with the video was moved: the editor state selects the node, the view's flag stayed `false`
		const props = {
			editor: { isEditable: true },
			node: { attrs: { path: "./clip.mp4" } },
			getPos: () => 0,
			selected: false,
		} as unknown as NodeViewProps;

		render(<EditVideo {...props} />);

		expect(jest.mocked(usePlayerPointer)).toHaveBeenLastCalledWith(expect.objectContaining({ selected: true }));
	});
});
