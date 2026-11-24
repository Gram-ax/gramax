import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import { bindEditor } from "@core-ui/stores/EditorStore";
import CopyArticles from "@ext/markdown/elements/copyArticles/copyArticles";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { render } from "@testing-library/react";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import ArticleUpdater from "./ArticleUpdater";
import ArticleUpdaterService from "./ArticleUpdaterService";

const mockRef = { path: "catalog/article.md", storageId: "" };
const mockUpdateProps = jest.fn();
const mockSetItemLinks = jest.fn();

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isTauri: true }) }));
jest.mock("@core-ui/ContextServices/ResourceService/ResourceService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { clear: () => {} } },
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { isReadOnly: false } } },
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (select: (state: unknown) => unknown) =>
		select({ update: mockUpdateProps, data: { ref: mockRef } }),
}));
jest.mock("@core-ui/stores/ItemLinksStore/ItemLinksStore.provider", () => ({
	useItemLinksStore: (select: (state: unknown) => unknown) => select({ setItemLinks: mockSetItemLinks }),
}));

const fetchMock = FetchService.fetch as jest.Mock;
const apiUrlCreator = { articlePath: "catalog/article", getArticlePageData: () => "page" } as unknown as ApiUrlCreator;

const doc = (...texts: string[]): JSONContent => ({
	type: "doc",
	content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

const openEditor = (content: JSONContent) => {
	const element = document.createElement("div");
	document.body.append(element);
	const editor = new Editor({ element, content, extensions: [Document, Paragraph, Text, CopyArticles] });
	bindEditor(editor);
	return editor;
};

const deleteLastParagraph = (editor: Editor) => {
	const { doc } = editor.state;
	editor.view.dispatch(editor.state.tr.delete(doc.content.size - doc.lastChild!.nodeSize, doc.content.size));
};

const readOnDisk = (content: JSONContent) => {
	let answer: () => void;
	const answered = new Promise<void>((resolve) => {
		answer = resolve;
	});
	fetchMock.mockImplementation(async () => {
		await answered;
		const data = {
			content: JSON.stringify(content),
			articleProps: { ref: mockRef, title: "Read before the edit" },
			itemLinks: [],
		};
		return { ok: true, json: async () => ({ data }) };
	});
	return () => answer();
};

const readDuringDeletion = async (onDisk: JSONContent) => {
	const editor = openEditor(doc("keep", "drop me"));
	render(
		<ArticleUpdater>
			<div />
		</ArticleUpdater>,
	);
	const listener = jest.fn();
	const unsubscribe = ArticleUpdaterService.onUpdated(listener);
	const answer = readOnDisk(onDisk);

	const reading = ArticleUpdaterService.update(apiUrlCreator, { keepLocalEdits: true });
	deleteLastParagraph(editor);
	answer();
	await reading;
	unsubscribe();

	return { editor, listener };
};

beforeEach(() => {
	fetchMock.mockReset();
	mockUpdateProps.mockReset();
	mockSetItemLinks.mockReset();
});

describe("ArticleUpdater", () => {
	test("a stale watcher read leaves the props, item links and listeners alone", async () => {
		const { editor, listener } = await readDuringDeletion(doc("keep", "drop me"));

		expect(editor.state.doc.textContent).toBe("keep");
		expect(mockUpdateProps).not.toHaveBeenCalled();
		expect(mockSetItemLinks).not.toHaveBeenCalled();
		expect(listener).not.toHaveBeenCalled();
	});

	test("a watcher read with a change made outside updates the props, item links and listeners", async () => {
		const { editor, listener } = await readDuringDeletion(doc("keep", "drop me", "pulled"));

		expect(editor.state.doc.textContent).toBe("keepdrop mepulled");
		expect(mockUpdateProps).toHaveBeenCalledWith(expect.objectContaining({ title: "Read before the edit" }));
		expect(mockSetItemLinks).toHaveBeenCalledWith([]);
		expect(listener).toHaveBeenCalledTimes(1);
	});
});
