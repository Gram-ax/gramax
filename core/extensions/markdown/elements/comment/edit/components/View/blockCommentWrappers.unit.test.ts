import { render } from "@testing-library/react";
import { createElement, type ReactNode } from "react";

/**
 * A block comment is only ever visible because the node view renders a BlockCommentView around its
 * content: the outline in ProseMirror.css is written as `.has-comment [data-comment="true"]`, so a
 * node that stores the comment but renders no wrapper shows nothing at all. Storage tests cannot
 * see that — these can.
 */

jest.mock("@ext/markdown/elements/article/edit/helpers/useBlockToolbar", () => ({
	useBlockToolbar: jest.fn(),
}));

jest.mock("@ext/markdown/core/element/NodeViewContextableWrapper", () => ({
	NodeViewContextableWrapper: ({ children }: { children: ReactNode }) => children,
}));

jest.mock("@tiptap/react", () => ({
	NodeViewContent: () => null,
	useCurrentEditor: () => ({ editor: null }),
}));

jest.mock("@core-ui/hooks/useMediaQuery", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => false,
}));

jest.mock("@components/Atoms/Icon", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

jest.mock("@ext/markdown/elements/codeBlockLowlight/edit/component/CodeBlockActions", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

jest.mock("@ext/markdown/elements/note/edit/components/NoteMenuActions", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

jest.mock("@ext/markdown/elements/codeBlockLowlight/edit/logic/Lowlight", () => ({
	checkLanguage: () => true,
	loadLanguage: async () => ({ registered: () => true }),
}));

import CodeBlockComponent from "@ext/markdown/elements/codeBlockLowlight/edit/component/CodeBlockComponent";
import EditNote from "@ext/markdown/elements/note/edit/components/Note";

const nodeViewProps = (attrs: Record<string, unknown>) =>
	({
		node: { attrs },
		editor: { isEditable: true, isDestroyed: false },
		getPos: () => 0,
		updateAttributes: () => undefined,
		// biome-ignore lint/suspicious/noExplicitAny: NodeViewProps carries far more than these views read
	}) as any;

const wrapperOf = (container: HTMLElement) => container.querySelector('[data-comment-block="true"]');

describe("a block that stores a comment also renders the wrapper that shows it", () => {
	test("a commented code block renders the wrapper carrying its id", () => {
		const { container } = render(
			createElement(CodeBlockComponent, nodeViewProps({ language: "ts", comment: { id: "7" } })),
		);

		expect(wrapperOf(container)?.getAttribute("data-comment-id")).toEqual("7");
	});

	test("an uncommented code block renders no wrapper to outline", () => {
		const { container } = render(
			createElement(CodeBlockComponent, nodeViewProps({ language: "ts", comment: { id: null } })),
		);

		expect(wrapperOf(container)).toBeNull();
	});

	test("a commented note renders the wrapper carrying its id", () => {
		const { container } = render(
			createElement(EditNote, nodeViewProps({ type: "note", collapsed: false, comment: { id: "7" } })),
		);

		expect(wrapperOf(container)?.getAttribute("data-comment-id")).toEqual("7");
	});

	test("an uncommented note renders no wrapper to outline", () => {
		const { container } = render(
			createElement(EditNote, nodeViewProps({ type: "note", collapsed: false, comment: { id: null } })),
		);

		expect(wrapperOf(container)).toBeNull();
	});
});
