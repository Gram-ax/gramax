import { ARTICLE_POPOVER_PADDING } from "@ext/markdown/core/edit/logic/articlePopover";
import { InlineLinkMenu } from "@ext/markdown/elements/link/edit/components/LinkMenu/InlineLinkMenu";
import { render } from "@testing-library/react";
import { createElement, type ReactNode } from "react";

interface MockTippyOptions {
	appendTo: () => HTMLElement | null;
	popperOptions: {
		modifiers: {
			name: string;
			options: { boundary: HTMLElement | string; padding?: Record<string, number> };
		}[];
	};
}

let mockTippyOptions: MockTippyOptions;
let mockShouldShow: () => boolean;

jest.mock("@core-ui/hooks/useMediaQuery", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest requires this ESM marker.
	__esModule: true,
	default: () => false,
}));
jest.mock("@core-ui/hooks/useEscapeKeyDown", () => ({ useEscapeKeydown: () => {} }));
jest.mock("@ext/markdown/elements/link/edit/hooks/useLinkMenuState", () => ({
	useLinkMenuState: () => ({
		mark: { attrs: { href: "/article" } },
		isOpen: true,
		shouldShow: () => true,
		onUpdate: jest.fn(),
		reset: jest.fn(),
		getMark: jest.fn(),
		handleDelete: jest.fn(),
	}),
}));
jest.mock("@ext/markdown/elements/link/edit/components/LinkMenu/LinkMenu", () => ({ LinkMenu: () => null }));
jest.mock("@ext/markdown/elements/customBubbleMenu/edit/components/CustomBubbleMenu", () => ({
	CustomBubbleMenu: ({
		children,
		shouldShow,
		tippyOptions,
	}: {
		children: ReactNode;
		shouldShow: () => boolean;
		tippyOptions: () => MockTippyOptions;
	}) => {
		mockTippyOptions = tippyOptions();
		mockShouldShow = shouldShow;
		return children;
	},
}));

describe("InlineLinkMenu", () => {
	it("keeps the link menu and its shadow inside the article content", () => {
		const articleBoundary = document.createElement("div");
		articleBoundary.className = "article-content-wrapper";
		const editorContainer = document.createElement("div");
		const editorDom = document.createElement("div");
		editorContainer.append(editorDom);
		articleBoundary.append(editorContainer);
		document.body.append(articleBoundary);

		const editor = {
			state: { selection: { empty: true, from: 1 }, doc: { content: { size: 2 } } },
			view: { dom: editorDom },
		};
		render(createElement(InlineLinkMenu, { editor: editor as never }));

		expect(mockTippyOptions.appendTo()).toBe(editorContainer);
		const preventOverflow = mockTippyOptions.popperOptions.modifiers.find(
			(modifier) => modifier.name === "preventOverflow",
		);
		expect(preventOverflow?.options.boundary).toBe(articleBoundary);
		expect(preventOverflow?.options.padding).toBe(ARTICLE_POPOVER_PADDING);
		expect(mockShouldShow()).toBe(true);

		articleBoundary.remove();
	});

	it("positions the link menu of an embedded editor by its scroll area", () => {
		const editor = {
			state: { selection: { empty: true, from: 1 }, doc: { content: { size: 2 } } },
			view: { dom: document.createElement("div") },
		};
		render(createElement(InlineLinkMenu, { constrainToScrollArea: true, editor: editor as never }));

		expect(mockTippyOptions.popperOptions.modifiers.map((modifier) => modifier.name)).toEqual([
			"flip",
			"preventOverflow",
			"visibleReference",
		]);
	});
});
