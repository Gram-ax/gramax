import applyPageContent from "@components/Article/ArticleUpdater/applyPageContent";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import resetDiffBaseline from "@ext/git/core/Diff/logic/resetDiffBaseline";
import CopyArticles from "@ext/markdown/elements/copyArticles/copyArticles";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { withFreshVideoFile } from "@ext/markdown/elements/video/edit/logic/followVideoFiles";
import pastedVideoPath from "@ext/markdown/elements/video/edit/logic/pastedVideoPath";
import { alertVideoNotBrought } from "@ext/markdown/elements/video/edit/logic/videoUploadAlerts";
import VideoFiles from "@ext/markdown/elements/video/edit/model/videoFiles";
import { EditorContextExtension, setEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import { Editor, type JSONContent, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));

jest.mock("@ext/markdown/elements/video/edit/logic/videoUploadAlerts", () => ({
	alertVideoNotBrought: jest.fn(() => Promise.resolve(false)),
}));

const VideoBlock = Node.create({
	name: "video",
	group: "block",
	atom: true,
	addAttributes: () => ({ path: { default: null }, title: { default: null }, cover: { default: null } }),
	parseHTML: () => [{ tag: "video-react-component" }],
	renderHTML: ({ HTMLAttributes }) => ["video-react-component", HTMLAttributes],
});

const Picture = Node.create({
	name: "image",
	group: "block",
	atom: true,
	addAttributes: () => ({ src: { default: null } }),
	renderHTML: () => ["img"],
});

const paragraph = (value: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text: value }] });
const video = (path: string, cover: string | null = null): JSONContent => ({ type: "video", attrs: { path, cover } });

let articleCount = 0;

const ownerOf = (articlePath: string) => {
	const resourceService = { id: undefined, provider: undefined } as unknown as ResourceServiceType;
	const apiUrlCreator = new ApiUrlCreator("", "catalog", articlePath);
	return { resourceService, apiUrlCreator };
};

const article = (...blocks: JSONContent[]): JSONContent => ({ type: "doc", content: [paragraph("Title"), ...blocks] });

const open = (...blocks: JSONContent[]) => {
	const owner = ownerOf(`catalog/article-${++articleCount}.md`);
	const editor = new Editor({
		element: document.createElement("div"),
		content: article(...blocks),
		extensions: [
			Document.extend({ content: "paragraph block+" }),
			Paragraph,
			Text,
			VideoBlock,
			Picture,
			UndoRedo,
			EditorContextExtension,
			CopyArticles,
			VideoFiles.configure(owner),
		],
	});

	const videoPositions = () => {
		const positions: number[] = [];
		editor.state.doc.descendants((node, pos) => {
			if (node.type.name === "video") positions.push(pos);
		});
		return positions;
	};

	const deleteVideoBlock = (index: number) => {
		editor.commands.setNodeSelection(videoPositions()[index]);
		editor.commands.deleteSelection();
	};

	const setCover = (cover: string | null) => {
		const tr = editor.state.tr.setNodeAttribute(videoPositions()[0], "cover", cover);
		editor.view.dispatch(cover ? withFreshVideoFile(tr) : tr);
	};

	return { editor, owner, deleteVideoBlock, setCover };
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const moves = () =>
	jest.mocked(FetchService.fetch).mock.calls.map(([url]) => {
		const { pathname, searchParams } = new URL(String(url), "http://app.test");
		return `${pathname.split("/").pop()} ${searchParams.get("src")}`;
	});

beforeEach(() => {
	jest.mocked(alertVideoNotBrought).mockClear();
	jest.mocked(FetchService.fetch)
		.mockReset()
		.mockResolvedValue({ ok: true, json: () => Promise.resolve(null) } as never);
});

describe("Files of videos in the editor", () => {
	test("a file comes back only after it is in the trash", async () => {
		const { editor, deleteVideoBlock } = open(video("./slow.mp4"), paragraph("After"));
		let finishTrash: (value: unknown) => void;
		jest.mocked(FetchService.fetch).mockReturnValueOnce(new Promise((resolve) => (finishTrash = resolve)));

		deleteVideoBlock(0);
		editor.commands.undo();
		await settle();
		expect(moves()).toEqual(["trash ./slow.mp4"]);

		finishTrash({ ok: true });
		await settle();
		expect(moves()).toEqual(["trash ./slow.mp4", "restore ./slow.mp4"]);
	});

	test("a page read replacing the content takes no file", async () => {
		const { editor } = open(video("./read.mp4"), paragraph("After"));

		applyPageContent(editor, article(paragraph("Body")));
		await settle();

		expect(moves()).toEqual([]);
	});

	test("a diff baseline reset to an article that dropped a video takes no file", async () => {
		const { editor: baseline } = open(video("./discarded.mp4"));
		const { editor: working } = open(paragraph("Body"));
		jest.mocked(FetchService.fetch).mockClear();

		resetDiffBaseline(working, baseline, () => undefined);
		await settle();

		expect(baseline.getJSON()).toEqual(working.getJSON());
		expect(moves()).toEqual([]);
	});

	test("an editor that is not written in takes no file", async () => {
		const { editor } = open(video("./shown.mp4"));
		editor.setEditable(false);

		editor.commands.setContent(article(paragraph("Body")));
		await settle();

		expect(moves()).toEqual([]);
	});

	test("an editor showing another revision takes no file", async () => {
		const { editor, deleteVideoBlock } = open(video("./revision.mp4"), paragraph("After"));
		setEditorContext(editor, { noWrite: true });

		deleteVideoBlock(0);
		await settle();

		expect(moves()).toEqual([]);
	});
});

describe("A video pasted from another article", () => {
	const origin = { domain: "app.test", workspace: "ws" };
	const sourceOf = (articlePath: string) => ({ catalogName: "catalog", articlePath, origin });

	test("comes back to its cut file only once the cut took it to the trash", async () => {
		const { owner, deleteVideoBlock } = open(video("./cut.mp4"), paragraph("After"));
		let finishTrash: (value: unknown) => void;
		jest.mocked(FetchService.fetch).mockReturnValueOnce(new Promise((resolve) => (finishTrash = resolve)));
		deleteVideoBlock(0);

		const source = sourceOf(owner.apiUrlCreator.articlePath);
		const pasted = pastedVideoPath("./cut.mp4", ownerOf("catalog/target.md"), source, origin);
		await settle();
		expect(moves()).toEqual(["trash ./cut.mp4"]);

		finishTrash({ ok: true });
		await pasted;
		expect(moves()).toEqual(["trash ./cut.mp4", "bring ./cut.mp4"]);
	});

	test("takes no path when the request to bring the file fails", async () => {
		jest.mocked(FetchService.fetch).mockResolvedValue({ ok: false } as never);
		const owner = ownerOf("catalog/target.md");

		expect(await pastedVideoPath("./clip.mp4", owner, sourceOf("catalog/source.md"), origin)).toBe("");
		expect(alertVideoNotBrought).not.toHaveBeenCalled();
	});
});
