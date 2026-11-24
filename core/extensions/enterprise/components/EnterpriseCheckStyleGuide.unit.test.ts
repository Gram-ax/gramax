import { getEditorStore, setEditorStore } from "@core-ui/stores/EditorStore";
import type { Editor } from "@tiptap/core";
import { checkArticleWithStyleGuide } from "./EnterpriseCheckStyleGuide";

const mockSetValue = jest.fn();
const mockResetValue = jest.fn();
const mockToast = jest.fn();
const mockCheckStyleGuide = jest.fn();

jest.mock("@components/Atoms/Icon", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { fetch: jest.fn().mockResolvedValue({ ok: true, json: async () => ({}) }) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	setValue: (...args: unknown[]) => mockSetValue(...args),
	resetValue: () => mockResetValue(),
}));
jest.mock("@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { Loading: "Loading" },
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({ value: { conf: { enterprise: {} } } }));
jest.mock("@core-ui/ContextServices/Workspace", () => ({ current: () => null }));
jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({ checkStyleGuide: mockCheckStyleGuide })),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/StyleGuide/logic/astToParagraphs", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => [{ id: "1", text: "Текст." }],
}));
jest.mock("@ui-kit/Dropdown", () => ({ DropdownMenuItem: () => null }));
jest.mock("@ui-kit/Toast", () => ({ toast: (...args: unknown[]) => mockToast(...args) }));

// Mirrors tiptap: destroy() nulls the command manager, and the `commands` getter then throws.
const createEditor = () => {
	const markSuggestions = jest.fn();
	let commandManager: { commands: { markSuggestions: jest.Mock } } | null = { commands: { markSuggestions } };
	const editor = {
		isDestroyed: false,
		state: { doc: {} },
		get commands() {
			return commandManager.commands;
		},
		destroy() {
			commandManager = null;
			this.isDestroyed = true;
		},
	};
	return { editor, markSuggestions };
};

const apiUrlCreator = { getArticleEditorContent: () => "/article-content" } as never;
const suggestions = [{ id: "1", text: "Исправленный текст." }];

describe("checkArticleWithStyleGuide", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		setEditorStore({ editor: null });
	});

	it("marks the suggestions and closes the loader", async () => {
		const { editor, markSuggestions } = createEditor();
		setEditorStore({ editor: editor as unknown as Editor });
		mockCheckStyleGuide.mockResolvedValue(suggestions);

		await checkArticleWithStyleGuide("https://ges", apiUrlCreator);

		expect(markSuggestions).toHaveBeenCalledWith([
			{ suggestion: "Исправленный текст.", originalSentence: "Текст." },
		]);
		expect(mockResetValue).toHaveBeenCalledTimes(1);
	});

	it("closes the loader and asks to rerun when the editor was destroyed during the check", async () => {
		const { editor, markSuggestions } = createEditor();
		setEditorStore({ editor: editor as unknown as Editor });
		mockCheckStyleGuide.mockImplementation(async () => {
			editor.destroy();
			setEditorStore({ editor: createEditor().editor as unknown as Editor });
			return suggestions;
		});

		await expect(checkArticleWithStyleGuide("https://ges", apiUrlCreator)).resolves.toBeUndefined();

		expect(markSuggestions).not.toHaveBeenCalled();
		expect(mockToast).toHaveBeenCalledWith("style-guide.article-changed", expect.anything());
		expect(mockResetValue).toHaveBeenCalledTimes(1);
	});

	it("does not apply the result to a text changed during the check", async () => {
		const { editor, markSuggestions } = createEditor();
		setEditorStore({ editor: editor as unknown as Editor });
		mockCheckStyleGuide.mockImplementation(async () => {
			editor.state = { doc: {} };
			return suggestions;
		});

		await checkArticleWithStyleGuide("https://ges", apiUrlCreator);

		expect(markSuggestions).not.toHaveBeenCalled();
		expect(mockToast).toHaveBeenCalledWith("style-guide.article-changed", expect.anything());
		expect(mockResetValue).toHaveBeenCalledTimes(1);
	});

	it("closes the loader when handling the result throws", async () => {
		const { editor, markSuggestions } = createEditor();
		markSuggestions.mockImplementation(() => {
			throw new Error("boom");
		});
		setEditorStore({ editor: editor as unknown as Editor });
		mockCheckStyleGuide.mockResolvedValue(suggestions);

		await expect(checkArticleWithStyleGuide("https://ges", apiUrlCreator)).rejects.toThrow("boom");

		expect(mockResetValue).toHaveBeenCalledTimes(1);
		expect(getEditorStore().editor).toBe(editor);
	});
});
