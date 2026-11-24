import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { showFailedTools, showLandedTools, showWaitingTools } from "./showLandedTools";

type FakeNode = {
	type: { name: string };
	attrs: { id?: string; type?: string | null; error?: { reason: string; state?: string } | null };
	isTextblock: boolean;
	childCount: number;
};

const mockEditor = {
	isDestroyed: false,
	template: undefined as string | undefined,
	nodes: [] as FakeNode[],
	setContent: jest.fn(),
};
const mockUpdateContent = jest.fn<Promise<void>, [string, ApiUrlCreator, string?]>();
const mockUpdateArticle = jest.fn<Promise<void>, [ApiUrlCreator]>();
const mockRefreshPage = jest.fn();
const mockWhenSaved = jest.fn<Promise<void>, []>();

jest.mock("@core-ui/stores/EditorStore", () => ({
	getEditorStore: () => ({
		editor: {
			get isDestroyed() {
				return mockEditor.isDestroyed;
			},
			commands: { setContent: mockEditor.setContent },
			storage: { editorContext: { articleProps: { template: mockEditor.template } } },
			state: {
				doc: {
					descendants: (visit: (node: FakeNode) => void) => mockEditor.nodes.forEach((node) => visit(node)),
					forEach: (visit: (node: FakeNode, offset: number, index: number) => void) =>
						mockEditor.nodes.forEach((node, index) => visit(node, 0, index)),
				},
			},
		},
	}),
}));
jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: () => mockRefreshPage() }));
jest.mock("@ext/markdown/elements/fragment/edit/components/FragmentUpdateService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		updateContent: (id: string, apiUrlCreator: ApiUrlCreator, scope?: string) =>
			mockUpdateContent(id, apiUrlCreator, scope),
	},
}));
jest.mock("@components/Article/ArticleUpdater/ArticleUpdaterService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { update: (apiUrlCreator: ApiUrlCreator) => mockUpdateArticle(apiUrlCreator) },
}));
jest.mock("../store/whenSaved", () => ({ whenSaved: () => mockWhenSaved() }));

const node = (name: string, childCount = 0, attrs: FakeNode["attrs"] = {}): FakeNode => ({
	type: { name },
	attrs,
	isTextblock: name === "paragraph",
	childCount,
});
const fragment = (id: string, type?: string) => node("fragment", 0, { id, type });
const title = node("paragraph", 1);
const emptyParagraph = node("paragraph");
const apiUrlCreator = {} as ApiUrlCreator;

beforeEach(() => {
	jest.clearAllMocks();
	mockEditor.isDestroyed = false;
	mockEditor.template = undefined;
	mockUpdateContent.mockResolvedValue(undefined);
	mockUpdateArticle.mockResolvedValue(undefined);
	mockWhenSaved.mockResolvedValue(undefined);
});

describe("showing what the page takes from the tools once they land", () => {
	test("updates every fragment block of the open editor under its own key, and hands it no new document", async () => {
		mockEditor.nodes = [
			title,
			fragment("req", "workspace"),
			fragment("own"),
			fragment("cat", "catalog"),
			node("paragraph", 1),
			fragment("req", "workspace"),
			fragment("own"),
			fragment("disc", "workspace"),
		];

		await showLandedTools(apiUrlCreator);

		expect(mockUpdateContent.mock.calls.map(([id, , scope]) => [id, scope])).toEqual([
			["req", "workspace"],
			["own", undefined],
			["cat", undefined],
			["disc", "workspace"],
		]);
		expect(mockUpdateArticle).not.toHaveBeenCalled();
		expect(mockEditor.setContent).not.toHaveBeenCalled();
		// A page refresh would replace the editor's document and put the caret at its start.
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});

	test("resolves when a fragment fails to update", async () => {
		mockEditor.nodes = [title, fragment("req", "workspace"), fragment("disc", "workspace")];
		mockUpdateContent.mockRejectedValueOnce(new Error("Failed to fetch"));

		await expect(showLandedTools(apiUrlCreator)).resolves.toBeUndefined();
		expect(mockUpdateContent).toHaveBeenCalledTimes(2);
	});

	test("refreshes the page when no editor is open", async () => {
		mockEditor.isDestroyed = true;
		mockEditor.nodes = [title, fragment("req", "workspace")];

		await showLandedTools(apiUrlCreator);

		expect(mockUpdateContent).not.toHaveBeenCalled();
		expect(mockRefreshPage).toHaveBeenCalledTimes(1);
	});

	test("reads back a template article that is still blank, once what was typed in its title is saved", async () => {
		mockEditor.template = "contract";
		mockEditor.nodes = [title, emptyParagraph];
		let saved: () => void;
		mockWhenSaved.mockReturnValue(new Promise((resolve) => (saved = resolve)));

		const shown = showLandedTools(apiUrlCreator);
		await Promise.resolve();
		expect(mockUpdateArticle).not.toHaveBeenCalled();
		saved();
		await shown;

		expect(mockUpdateArticle).toHaveBeenCalledWith(apiUrlCreator);
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});

	test("leaves a template article alone once it has content of its own, even typed while a save was pending", async () => {
		mockEditor.template = "contract";
		mockEditor.nodes = [title, node("paragraph", 1)];
		await showLandedTools(apiUrlCreator);

		mockEditor.nodes = [title, emptyParagraph];
		let saved: () => void;
		mockWhenSaved.mockReturnValue(new Promise((resolve) => (saved = resolve)));
		const shown = showLandedTools(apiUrlCreator);
		mockEditor.nodes = [title, node("paragraph", 1)];
		saved();
		await shown;

		expect(mockUpdateArticle).not.toHaveBeenCalled();
	});

	test("does not read back a blank article that has no template", async () => {
		mockEditor.nodes = [title, emptyParagraph];

		await showLandedTools(apiUrlCreator);

		expect(mockUpdateArticle).not.toHaveBeenCalled();
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});
});

describe("showing on a page that waited for the tools that they failed to load", () => {
	const waiting = (id: string) =>
		node("fragment", 0, { id, type: "workspace", error: { reason: "scope-not-ready", state: "loading" } });

	test("reads the open article back, once what was typed is saved, when a fragment in it waits for the tools", async () => {
		mockEditor.nodes = [title, fragment("own"), waiting("req")];
		let saved: () => void;
		mockWhenSaved.mockReturnValue(new Promise((resolve) => (saved = resolve)));

		const shown = showFailedTools(apiUrlCreator);
		await Promise.resolve();
		expect(mockUpdateArticle).not.toHaveBeenCalled();
		saved();
		await shown;

		expect(mockUpdateArticle).toHaveBeenCalledWith(apiUrlCreator);
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});

	test("leaves an open article that waits for nothing as it is, caret included", async () => {
		mockEditor.nodes = [
			title,
			fragment("own"),
			node("fragment", 0, { id: "gone", error: { reason: "not-found-in-scopes" } }),
		];

		await showFailedTools(apiUrlCreator);

		expect(mockUpdateArticle).not.toHaveBeenCalled();
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});

	test("refreshes the page when no editor is open", async () => {
		mockEditor.isDestroyed = true;

		await showFailedTools(apiUrlCreator);

		expect(mockRefreshPage).toHaveBeenCalledTimes(1);
	});
});

describe("showing the tools to the fragments that waited while a reload deleted nothing", () => {
	const waiting = (id: string) =>
		node("fragment", 0, { id, type: "workspace", error: { reason: "scope-not-ready", state: "loading" } });

	test("updates only the waiting fragment blocks of the open editor, and hands it no new document", async () => {
		mockEditor.nodes = [title, fragment("own"), waiting("req"), fragment("shown", "workspace")];

		await showWaitingTools(apiUrlCreator);

		expect(mockUpdateContent.mock.calls.map(([id, , scope]) => [id, scope])).toEqual([["req", "workspace"]]);
		expect(mockUpdateArticle).not.toHaveBeenCalled();
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});

	test("leaves a page without an open editor as it is", async () => {
		mockEditor.isDestroyed = true;

		await showWaitingTools(apiUrlCreator);

		expect(mockUpdateContent).not.toHaveBeenCalled();
		expect(mockRefreshPage).not.toHaveBeenCalled();
	});
});
