import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import { bindEditor } from "@core-ui/stores/EditorStore";
import CopyArticles from "@ext/markdown/elements/copyArticles/copyArticles";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import ArticleUpdaterService from "./ArticleUpdaterService";
import beginContentUpdate from "./beginContentUpdate";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));

const fetchMock = FetchService.fetch as jest.Mock;

const doc = (...texts: string[]): JSONContent => ({
	type: "doc",
	content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

const ARTICLE = "catalog/article.md";
const apiUrlCreator = { articlePath: "catalog/article", getArticlePageData: () => "page" } as unknown as ApiUrlCreator;

const openEditor = (content: JSONContent) => {
	const element = document.createElement("div");
	document.body.append(element);
	const editor = new Editor({ element, content, extensions: [Document, Paragraph, Text, CopyArticles] });
	bindEditor(editor);
	return editor;
};

const deleteLastParagraph = (editor: Editor) => {
	const { doc } = editor.state;
	const last = doc.lastChild!;
	editor.view.dispatch(editor.state.tr.delete(doc.content.size - last.nodeSize, doc.content.size));
};

const readOnDisk = (content: JSONContent) => {
	let answer: () => void;
	const answered = new Promise<void>((resolve) => {
		answer = resolve;
	});
	fetchMock.mockImplementation(async () => {
		await answered;
		const data = { content: JSON.stringify(content), articleProps: { ref: { path: ARTICLE, storageId: "" } } };
		return { ok: true, json: async () => ({ data }) };
	});
	return () => answer();
};

beforeEach(() => {
	fetchMock.mockReset();
	ArticleUpdaterService.bindUpdate(
		(options) => {
			const content = beginContentUpdate(options);
			return {
				isStale: (data) => content.isStale(data.content),
				apply: (data) => content.apply(data.content),
			};
		},
		() => true,
	);
});

describe("A page read reaching the open article", () => {
	test("a watcher read with no edit in between applies the change on disk", async () => {
		const editor = openEditor(doc("keep", "drop me"));
		const answer = readOnDisk(doc("keep", "changed outside"));

		const reading = ArticleUpdaterService.update(apiUrlCreator, { keepLocalEdits: true });
		answer();
		await reading;

		expect(editor.state.doc.textContent).toBe("keepchanged outside");
	});

	test("an explicit read replaces the document even over an edit made while it ran", async () => {
		const editor = openEditor(doc("keep", "drop me"));
		const answer = readOnDisk(doc("keep", "after checkout"));

		const reading = ArticleUpdaterService.update(apiUrlCreator);
		deleteLastParagraph(editor);
		answer();
		await reading;

		expect(editor.state.doc.textContent).toBe("keepafter checkout");
	});
});
