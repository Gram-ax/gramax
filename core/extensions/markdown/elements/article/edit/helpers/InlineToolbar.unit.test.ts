import {
	ArticleDimensionsContext,
	createArticleDimensions,
} from "@components/Layouts/CatalogLayout/ArticleLayout/useArticleDimensions";
import { InlineToolbar } from "@ext/markdown/elements/article/edit/helpers/InlineToolbar";
import type { ToolbarContext } from "@ext/markdown/elements/article/edit/helpers/resolveToolbarContext";
import { act, render, screen } from "@testing-library/react";
import { createElement, type ReactNode } from "react";

let mockShouldShow: (props: { editor: unknown }) => boolean;
interface MockTippyOptions {
	appendTo: () => HTMLElement | null;
	zIndex?: number;
	onShow: (instance: unknown) => void;
	onHide: (instance?: { popper: HTMLElement }) => void;
	onHidden: () => void;
	moveTransition: string;
	popperOptions?: {
		modifiers: {
			name: string;
			options: { boundary: HTMLElement | HTMLElement[] | "clippingParents"; padding: Record<string, number> };
		}[];
	};
}

let mockTippyOptions: MockTippyOptions;

jest.mock("@ext/markdown/elements/article/edit/helpers/InlineEditPanel", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest requires this ESM marker.
	__esModule: true,
	default: ({
		isInTable,
		isCellSelection,
		toolbarContext,
	}: {
		isInTable: boolean;
		isCellSelection: boolean;
		toolbarContext?: ToolbarContext;
	}) =>
		require("react").createElement("div", {
			"data-context": toolbarContext?.kind,
			"data-cell-selection": isCellSelection,
			"data-in-table": isInTable,
			"data-testid": "inline-edit-panel",
		}),
}));
jest.mock("@ext/markdown/elements/article/edit/helpers/resolveToolbarContext", () => ({
	resolveToolbarContext: (state: { context?: ToolbarContext }) => state.context ?? { kind: "text" },
}));
jest.mock("prosemirror-tables", () => ({
	CellSelection: class MockCellSelection {},
	isInTable: (state: { inTable: boolean }) => state.inTable,
}));
jest.mock("@ext/markdown/elements/customBubbleMenu/edit/components/CustomBubbleMenu", () => ({
	CustomBubbleMenu: ({
		children,
		shouldShow,
		tippyOptions,
	}: {
		children: ReactNode;
		shouldShow: typeof mockShouldShow;
		tippyOptions: MockTippyOptions | (() => MockTippyOptions);
	}) => {
		mockShouldShow = shouldShow;
		mockTippyOptions = typeof tippyOptions === "function" ? tippyOptions() : tippyOptions;
		return require("react").createElement("div", null, children);
	},
}));

describe("InlineToolbar", () => {
	test("keeps the block controls until hiding ends and refreshes them when shown again", () => {
		const editor = {
			commands: { focus: jest.fn() },
			on: jest.fn(),
			off: jest.fn(),
			state: { inTable: false, selection: {}, context: { kind: "container", pos: 1 } as ToolbarContext },
			storage: { comment: { openedComment: null, positions: new Map() } },
			view: { dom: document.createElement("div") },
		};
		let visible = true;
		render(createElement(InlineToolbar, { editor: editor as never, shouldShow: () => visible }));
		act(() => mockShouldShow({ editor }));
		expect(screen.getByTestId("inline-edit-panel").getAttribute("data-context")).toBe("container");

		editor.state.context = { kind: "text" };
		visible = false;
		act(() => {
			mockShouldShow({ editor });
			mockTippyOptions.onHide();
		});
		expect(screen.getByTestId("inline-edit-panel").getAttribute("data-context")).toBe("container");
		act(() => mockTippyOptions.onHidden());
		expect(screen.queryByTestId("inline-edit-panel")).toBeNull();

		visible = true;
		act(() => mockShouldShow({ editor }));
		expect(screen.getByTestId("inline-edit-panel").getAttribute("data-context")).toBe("text");
	});

	test("mounts the edit panel only while the bubble menu is visible", () => {
		const editor = {
			commands: { focus: jest.fn() },
			on: jest.fn(),
			off: jest.fn(),
			state: { inTable: false, selection: {} },
			view: { dom: document.createElement("div") },
		};
		render(
			createElement(InlineToolbar, {
				editor: editor as never,
				shouldShow: () => true,
			}),
		);

		expect(screen.queryByTestId("inline-edit-panel")).toBeNull();

		act(() => mockShouldShow({ editor }));

		expect(screen.queryByTestId("inline-edit-panel")).not.toBeNull();

		act(() => mockTippyOptions.onHide());

		expect(screen.queryByTestId("inline-edit-panel")).not.toBeNull();

		act(() => mockTippyOptions.onHidden());

		expect(screen.queryByTestId("inline-edit-panel")).toBeNull();
	});

	test("uses the current table selection when the edit panel mounts", () => {
		const { CellSelection } = require("prosemirror-tables");
		const editor = {
			commands: { focus: jest.fn() },
			on: jest.fn(),
			off: jest.fn(),
			state: { inTable: true, selection: new CellSelection() },
			view: { dom: document.createElement("div") },
		};
		render(
			createElement(InlineToolbar, {
				editor: editor as never,
				shouldShow: () => true,
			}),
		);

		act(() => mockShouldShow({ editor }));

		expect(screen.getByTestId("inline-edit-panel").getAttribute("data-in-table")).toBe("true");
		expect(screen.getByTestId("inline-edit-panel").getAttribute("data-cell-selection")).toBe("true");
	});

	test("limits the toolbar to the measured article width", () => {
		const dimensions = createArticleDimensions();
		dimensions.setWidth(640);
		const editor = {
			commands: { focus: jest.fn() },
			on: jest.fn(),
			off: jest.fn(),
			state: { inTable: false, selection: {} },
			view: { dom: document.createElement("div") },
		};

		const { container } = render(
			createElement(
				ArticleDimensionsContext.Provider,
				{ value: dimensions },
				createElement(InlineToolbar, {
					editor: editor as never,
					shouldShow: () => true,
				}),
			),
		);

		const toolbar = container.querySelector<HTMLElement>(".article-popover");
		expect(toolbar?.style.getPropertyValue("--article-content-wrapper-width")).toBe("640px");
		expect(toolbar?.style.maxWidth).toBe("var(--article-content-wrapper-width)");
	});

	test("keeps the toolbar inside the article content boundary", () => {
		const articleBoundary = document.createElement("div");
		articleBoundary.className = "article-content-wrapper";
		const editorContainer = document.createElement("div");
		const editorDom = document.createElement("div");
		editorContainer.append(editorDom);
		articleBoundary.append(editorContainer);
		document.body.append(articleBoundary);

		const editor = {
			commands: { focus: jest.fn() },
			on: jest.fn(),
			off: jest.fn(),
			state: { inTable: false, selection: {} },
			view: { dom: editorDom },
		};
		editorContainer.style.overflowY = "auto";
		const setProps = jest.fn();
		render(
			createElement(InlineToolbar, {
				editor: editor as never,
				shouldShow: () => true,
			}),
		);

		act(() =>
			mockTippyOptions.onShow({
				props: { placement: "top-start" },
				popperInstance: { update: jest.fn() },
				setProps,
			}),
		);

		expect(mockTippyOptions.popperOptions).toEqual({
			modifiers: [
				{
					name: "preventOverflow",
					options: {
						boundary: articleBoundary,
						padding: { bottom: 56, left: 48, right: 48, top: 48 },
					},
				},
			],
		});
		expect(setProps).not.toHaveBeenCalled();

		articleBoundary.remove();
	});

	test("mounts the article toolbar beside the editor inside the paint-contained article layout", () => {
		const catalogViewportContent = document.createElement("div");
		catalogViewportContent.className = "catalog-viewport-content";
		const articleLayout = document.createElement("div");
		articleLayout.className = "article-layout";
		const articleBoundary = document.createElement("div");
		articleBoundary.className = "article-content-wrapper";
		const editorContainer = document.createElement("div");
		const editorDom = document.createElement("div");
		editorContainer.append(editorDom);
		articleBoundary.append(editorContainer);
		articleLayout.append(articleBoundary);
		catalogViewportContent.append(articleLayout);
		document.body.append(catalogViewportContent);

		const editor = {
			commands: { focus: jest.fn() },
			on: jest.fn(),
			off: jest.fn(),
			state: { inTable: false, selection: {} },
			view: { dom: editorDom },
		};
		render(
			createElement(InlineToolbar, {
				editor: editor as never,
				shouldShow: () => true,
			}),
		);

		expect(mockTippyOptions.appendTo()).toBe(editorContainer);

		catalogViewportContent.remove();
	});

	test("mounts the toolbar in the body out of a container that clips it, without animating its scroll moves", () => {
		const card = document.createElement("div");
		const editorDom = document.createElement("div");
		card.append(editorDom);
		const editor = {
			commands: { focus: jest.fn() },
			on: jest.fn(),
			off: jest.fn(),
			state: { inTable: false, selection: {} },
			view: { dom: editorDom },
		};
		render(
			createElement(InlineToolbar, {
				boundaryRef: { current: card },
				editor: editor as never,
				portalToBody: true,
				shouldShow: () => true,
			}),
		);

		expect(mockTippyOptions.appendTo()).toBe(document.body);
		expect(mockTippyOptions.moveTransition).toBe("");
	});

	describe("focus when the toolbar hides", () => {
		const setup = () => {
			const editor = {
				commands: { focus: jest.fn() },
				on: jest.fn(),
				off: jest.fn(),
				state: { inTable: false, selection: {}, context: { kind: "text" } as ToolbarContext },
				view: { dom: document.createElement("div") },
			};
			render(createElement(InlineToolbar, { editor: editor as never, shouldShow: () => true }));
			act(() => mockShouldShow({ editor }));
			return editor;
		};
		const popper = document.createElement("div");
		const field = (parent: HTMLElement) => {
			const input = document.createElement("input");
			parent.appendChild(input);
			input.focus();
			return input;
		};

		afterEach(() => {
			document.body.innerHTML = "";
		});

		test("goes back to the text it worked on", () => {
			const editor = setup();
			act(() => mockTippyOptions.onHide({ popper }));
			expect(editor.commands.focus).toHaveBeenCalled();
		});

		test("stays in a field of the article the author went on to, such as a scenario answer", () => {
			const editor = setup();
			field(document.body);
			act(() => mockTippyOptions.onHide({ popper }));
			expect(editor.commands.focus).not.toHaveBeenCalled();
		});

		test("leaves a field of the toolbar itself for the text", () => {
			const editor = setup();
			document.body.appendChild(popper);
			field(popper);
			act(() => mockTippyOptions.onHide({ popper }));
			expect(editor.commands.focus).toHaveBeenCalled();
		});
	});

	test("keeps the inline toolbar below the floating panel layer", () => {
		const editor = {
			commands: { focus: jest.fn() },
			on: jest.fn(),
			off: jest.fn(),
			state: { inTable: false, selection: {} },
			view: { dom: document.createElement("div") },
		};
		render(
			createElement(InlineToolbar, {
				editor: editor as never,
				shouldShow: () => true,
			}),
		);

		expect(mockTippyOptions.zIndex).toBe(49);
	});

	test("positions the toolbar of an embedded editor by its scroll area", () => {
		const editor = {
			commands: { focus: jest.fn() },
			on: jest.fn(),
			off: jest.fn(),
			state: { inTable: false, selection: {} },
			view: { dom: document.createElement("div") },
		};
		render(
			createElement(InlineToolbar, {
				constrainToScrollArea: true,
				editor: editor as never,
				shouldShow: () => true,
			}),
		);

		expect(mockTippyOptions.popperOptions?.modifiers.map((modifier) => modifier.name)).toEqual([
			"flip",
			"preventOverflow",
			"visibleReference",
		]);
	});

	test("delegates visibility to its caller without reading comment storage", () => {
		const editor = {
			commands: { focus: jest.fn() },
			on: jest.fn(),
			off: jest.fn(),
			state: {
				inTable: false,
				selection: {},
				context: { kind: "file", from: 1, to: 3, resourcePath: "a.pdf" } as ToolbarContext,
			},
			view: { dom: document.createElement("div") },
			get storage() {
				throw new Error("Toolbar must not read comment storage");
			},
		};
		const shouldShow = jest.fn(() => true);
		render(createElement(InlineToolbar, { editor: editor as never, shouldShow }));

		act(() => {
			mockShouldShow({ editor });
		});

		expect(shouldShow).toHaveBeenCalledWith({ editor });
		expect(screen.getByTestId("inline-edit-panel").getAttribute("data-context")).toBe("file");
	});
});
