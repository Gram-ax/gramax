import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import ArticleExtensions from "./ArticleExtensions";

const makeEditor = (isEditable: boolean) => ({
	isEditable,
	isDestroyed: false,
	state: {},
	on: jest.fn(),
	off: jest.fn(),
	view: { state: { tr: { setMeta: jest.fn(() => ({})) } }, dispatch: jest.fn() },
});

let mockIsMobile = true;
let mockIsWorkspaceTemplate = false;
let mockEditor: ReturnType<typeof makeEditor> | null = null;
const mockToolbarEditorSpy = jest.fn();

jest.mock("@ext/workspaceTools/components", () => ({
	useIsWorkspaceTemplate: () => mockIsWorkspaceTemplate,
}));

jest.mock("@core-ui/ContextServices/ButtonStateService/ButtonStateService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { Provider: ({ children }: { children: React.ReactNode }) => children },
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { conf: { ai: { enabled: false }, isReadOnly: false } } },
}));
jest.mock("@core-ui/hooks/useAudioRecorder", () => ({ isActive: () => false }));
jest.mock("@core-ui/hooks/useMediaQuery", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => mockIsMobile,
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: () => undefined,
}));
jest.mock("@core-ui/stores/EditorStore", () => ({
	useEditorStore: (selector: (state: object) => unknown) => selector({ editor: mockEditor, isSmallEditor: false }),
}));
jest.mock("@ext/ai/components/Audio/AudioRecorderService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { recorderState: null } },
}));
jest.mock("@ext/ai/components/Audio/Toolbar", () => ({ ArticleAudioToolbar: () => null }));
jest.mock("@ext/ai/components/useLegacyAiAvailable", () => ({ useLegacyAiAvailable: () => false }));
jest.mock("@ext/git/actions/Revisions/logic/hooks/useIsRevision", () => ({ useIsRevision: () => false }));
jest.mock("@ext/git/actions/Revisions/logic/hooks/useRevisionBarInfo", () => ({ useRevisionBarInfo: () => null }));
jest.mock("@ext/git/core/Diff/logic/hooks/useIsDiffView", () => ({ useIsDiffView: () => false }));
jest.mock("@ext/markdown/core/edit/components/Menu/Menus/Toolbar", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: ({ editor, isTemplate }: { editor?: unknown; isTemplate?: boolean }) => {
		mockToolbarEditorSpy(editor);
		return require("react").createElement("div", {
			"data-testid": "toolbar-content",
			"data-is-template": Boolean(isTemplate),
		});
	},
}));
jest.mock("@ext/markdown/core/edit/logic/Toolbar/useToolbarViewport", () => ({
	useToolbarViewport: () => null,
}));

describe("ArticleExtensions", () => {
	beforeEach(() => {
		mockIsMobile = true;
		mockIsWorkspaceTemplate = false;
		mockEditor = null;
		mockToolbarEditorSpy.mockClear();
	});

	it("enables template property types in the shared-template toolbar", () => {
		mockIsWorkspaceTemplate = true;
		render(createElement(ArticleExtensions));

		expect(screen.getByTestId("toolbar-content").getAttribute("data-is-template")).toBe("true");
	});

	it("keeps article property types outside shared templates", () => {
		render(createElement(ArticleExtensions));

		expect(screen.getByTestId("toolbar-content").getAttribute("data-is-template")).toBe("false");
	});

	it("keeps the mobile sticky toolbar in the article scroll context", () => {
		const { container } = render(
			createElement("div", { className: "article-layout" }, createElement(ArticleExtensions)),
		);

		const toolbar = screen.getByTestId("toolbar-content");
		const positionWrapper = toolbar.closest(".sticky");
		expect(container.contains(toolbar)).toBe(true);
		expect(positionWrapper).not.toBeNull();
		expect(positionWrapper?.classList.contains("fixed")).toBe(false);
	});

	it("shows no toolbar on a page sent in read mode, as for an item that cannot be edited", () => {
		render(createElement(ArticleExtensions, { isReadMode: true }));

		expect(screen.queryByTestId("toolbar-content")).toBeNull();
	});

	it("keeps the desktop sticky toolbar in the article scroll context", () => {
		mockIsMobile = false;
		const { container } = render(
			createElement("div", { className: "article-layout" }, createElement(ArticleExtensions)),
		);

		expect(container.contains(screen.getByTestId("toolbar-content"))).toBe(true);
	});

	it("withholds a non-editable editor from the editing toolbar while passing an editable one", () => {
		mockEditor = makeEditor(false);
		const { rerender } = render(createElement(ArticleExtensions));
		expect(mockToolbarEditorSpy).toHaveBeenLastCalledWith(null);

		const editableEditor = makeEditor(true);
		mockEditor = editableEditor;
		rerender(createElement(ArticleExtensions));
		expect(mockToolbarEditorSpy).toHaveBeenLastCalledWith(editableEditor);
	});
});
