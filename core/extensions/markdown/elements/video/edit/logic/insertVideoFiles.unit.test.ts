import { beginArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import t from "@ext/localization/locale/translate";
import insertVideoFiles, { uploadIntoVideoBlock } from "@ext/markdown/elements/video/edit/logic/insertVideoFiles";
import {
	approveVideoFile,
	discardSavedVideo,
	noticeVideosOutsideLfs,
	saveVideoFile,
	trashSavedVideo,
	type VideoUploadTarget,
} from "@ext/markdown/elements/video/edit/logic/videoUpload";
import videoUploads, {
	stopVideoUploadsForNewDocument,
	videoUploadIn,
	withoutVideoPlaceholders,
} from "@ext/markdown/elements/video/edit/logic/videoUploads";
import { history } from "@tiptap/pm/history";
import { type Node, Schema } from "@tiptap/pm/model";
import { EditorState, type Selection, TextSelection, type Transaction } from "@tiptap/pm/state";
import { toast } from "@ui-kit/Toast";
import type { DecorationSet, EditorView } from "prosemirror-view";

jest.mock("@ext/markdown/elements/video/edit/logic/videoUpload", () => ({
	approveVideoFile: jest.fn(),
	saveVideoFile: jest.fn(),
	discardSavedVideo: jest.fn(),
	followArticleRenames: () => () => {},
	trashSavedVideo: jest.fn(),
	noticeVideosOutsideLfs: jest.fn(),
}));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));

const schema = new Schema({
	nodes: {
		doc: { content: "paragraph block+" },
		paragraph: { group: "block", content: "inline*", toDOM: () => ["p", 0] },
		video: {
			group: "block",
			atom: true,
			draggable: true,
			attrs: {
				path: { default: "" },
				title: { default: "" },
				width: { default: null },
				height: { default: null },
			},
		},
		inlineImage: { group: "inline", inline: true, atom: true },
		text: { group: "inline" },
	},
});

const p = (text: string) => schema.nodes.paragraph.create(null, text ? schema.text(text) : null);

const uploads = videoUploads();

const fakeView = (doc: Node, cursor: number | ((doc: Node) => Selection)) => {
	const selection = typeof cursor === "number" ? TextSelection.create(doc, cursor) : cursor(doc);
	const view = {
		state: EditorState.create({ doc, selection, plugins: [history(), uploads] }),
		isDestroyed: false,
		dispatch: (tr: Transaction) => {
			view.state = view.state.apply(tr);
		},
	};
	return view;
};

const blocksOf = (doc: Node) => {
	const out: string[] = [];
	doc.forEach((node) => out.push(node.type.name === "video" ? `video:${node.attrs.path}` : node.textContent));
	return out;
};

const blocks = (view: { state: EditorState }) => blocksOf(view.state.doc);

const lastBlockPos = ({ doc }: EditorState) => doc.content.size - doc.lastChild.nodeSize;

const uploadShownAt = (state: EditorState, pos: number) => {
	const decorations = uploads.props.decorations.call(uploads, state) as DecorationSet;
	return videoUploadIn(decorations.find(pos, pos + 1));
};

const file = (name: string) => new File(["v"], name, { type: "video/mp4" });
const target = {
	fileName: "article",
	hasGitSource: true,
	apiUrlCreator: new ApiUrlCreator("", "docs", "docs/article.md"),
} as VideoUploadTarget;

beforeEach(() => {
	jest.mocked(approveVideoFile).mockImplementation(async (f) => ({
		file: f,
		extension: "mp4",
		size: null,
		remux: false,
	}));
	jest.mocked(saveVideoFile).mockImplementation(async ({ file }) => ({
		path: `./${file.name}`,
		lfs: true,
		size: null,
	}));
});
afterEach(() => jest.clearAllMocks());

describe("insertVideoFiles", () => {
	test("the block follows edits made while the file is saving", async () => {
		const view = fakeView(schema.nodes.doc.create(null, [p("Title"), p("Text")]), 10);
		jest.mocked(saveVideoFile).mockImplementation(async () => {
			view.dispatch(view.state.tr.insert(7, p("Typed meanwhile")));
			return { path: "./a.mp4", lfs: true, size: null };
		});

		await insertVideoFiles(view as unknown as EditorView, [file("a.mp4")], target);

		expect(blocks(view)).toEqual(["Title", "Typed meanwhile", "Text", "video:./a.mp4"]);
	});

	test("the block takes its file when the author edits it while the file is saving", async () => {
		const view = fakeView(schema.nodes.doc.create(null, [p("Title"), p("Text")]), 10);
		jest.mocked(saveVideoFile).mockImplementationOnce(async () => {
			const pos = view.state.doc.content.size - view.state.doc.lastChild.nodeSize;
			view.dispatch(view.state.tr.setNodeAttribute(pos, "title", "Caption"));
			return { path: "./a.mp4", lfs: true, size: null };
		});

		await insertVideoFiles(view as unknown as EditorView, [file("a.mp4"), file("b.mp4")], target);

		expect(blocks(view)).toEqual(["Title", "Text", "video:./a.mp4", "video:./b.mp4"]);
		expect(view.state.doc.child(2).attrs.title).toBe("Caption");
	});

	test("the block takes its file when the author drags it elsewhere while the file is saving", async () => {
		const view = fakeView(schema.nodes.doc.create(null, [p("Title"), p("Text"), p("End")]), 10);
		jest.mocked(saveVideoFile).mockImplementation(async () => {
			const { doc } = view.state;
			const pos = doc.child(0).nodeSize + doc.child(1).nodeSize;
			const block = doc.nodeAt(pos);
			const tr = view.state.tr.delete(pos, pos + block.nodeSize);
			view.dispatch(tr.insert(tr.doc.content.size, block));
			return { path: "./a.mp4", lfs: true, size: null };
		});

		await insertVideoFiles(view as unknown as EditorView, [file("a.mp4")], target);

		expect(blocks(view)).toEqual(["Title", "Text", "End", "video:./a.mp4"]);
	});

	test("a save that throws takes its empty block away, tells the author and follows nothing", async () => {
		const view = fakeView(schema.nodes.doc.create(null, [p("Title"), p("Text")]), 10);
		jest.mocked(saveVideoFile).mockRejectedValueOnce(new Error("the chunk is gone"));

		await insertVideoFiles(view as unknown as EditorView, [file("a.mp4"), file("b.mp4")], target);

		expect(blocks(view)).toEqual(["Title", "Text"]);
		expect(uploads.getState(view.state).blocks).toEqual([]);
		expect(toast).toHaveBeenCalledTimes(1);
	});

	test("once the batch's block is gone, the rest of the batch is not inserted", async () => {
		const view = fakeView(schema.nodes.doc.create(null, [p("Title"), p("Text")]), 10);
		jest.mocked(saveVideoFile).mockImplementationOnce(async () => {
			const { doc } = view.state;
			view.dispatch(view.state.tr.delete(doc.content.size - doc.lastChild.nodeSize, doc.content.size));
			return { path: "./a.mp4", lfs: false, size: null };
		});

		await insertVideoFiles(view as unknown as EditorView, [file("a.mp4"), file("b.mp4")], target);

		expect(blocks(view)).toEqual(["Title", "Text"]);
		expect(saveVideoFile).toHaveBeenCalledTimes(1);
		expect(noticeVideosOutsideLfs).toHaveBeenCalledWith([], target);
	});

	describe("the document as saved", () => {
		test("holds the batch's saved block while the next file is saving", async () => {
			const view = fakeView(schema.nodes.doc.create(null, [p("Title"), p("Text")]), 10);
			let whileSaving: Node;
			jest.mocked(saveVideoFile)
				.mockResolvedValueOnce({ path: "./a.mp4", lfs: true, size: null })
				.mockImplementationOnce(async () => {
					whileSaving = withoutVideoPlaceholders(view.state);
					return { path: "./b.mp4", lfs: true, size: null };
				});

			await insertVideoFiles(view as unknown as EditorView, [file("a.mp4"), file("b.mp4")], target);

			expect(blocksOf(whileSaving)).toEqual(["Title", "Text", "video:./a.mp4"]);
		});
	});

	describe("a cancelled save", () => {
		const cancelLastBlock = (view: { state: EditorState }) =>
			uploadShownAt(view.state, lastBlockPos(view.state)).onCancel();

		test("discards a file saved just as it was cancelled", async () => {
			const view = fakeView(schema.nodes.doc.create(null, [p("Title"), p("Text")]), 10);
			jest.mocked(saveVideoFile).mockImplementationOnce(async () => {
				cancelLastBlock(view);
				return { path: "./a.mp4", lfs: true, size: null };
			});

			await insertVideoFiles(view as unknown as EditorView, [file("a.mp4"), file("b.mp4")], target);

			expect(blocks(view)).toEqual(["Title", "Text", "video:./b.mp4"]);
			expect(discardSavedVideo).toHaveBeenCalledWith({ path: "./a.mp4", lfs: true, size: null }, target);
			expect(noticeVideosOutsideLfs).toHaveBeenCalledWith([{ path: "./b.mp4", lfs: true, size: null }], target);
		});
	});
});

describe("a file saved before the article write that names it lands", () => {
	const synced = () => schema.nodes.doc.create(null, [p("Title"), p("Text")]);
	const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

	test("goes to the trash with its block when a page read from before that write replaces the document, and is named", async () => {
		const view = fakeView(schema.nodes.doc.create(null, [p("Title"), p("Text")]), 10);
		const releaseWrite = beginArticleWrite("docs", "docs/article.md");

		await insertVideoFiles(view as unknown as EditorView, [file("a.mp4")], target);
		stopVideoUploadsForNewDocument(view.state, synced());
		releaseWrite();

		expect(trashSavedVideo).toHaveBeenCalledWith({ path: "./a.mp4", lfs: true, size: null }, target);
		expect(discardSavedVideo).not.toHaveBeenCalled();
		expect(toast).toHaveBeenCalledWith(
			t("editor.video.error.upload-stopped.title"),
			expect.objectContaining({ size: "lg", description: expect.stringContaining("a.mp4") }),
		);
	});

	test("stays once that write has landed, whatever a later document holds", async () => {
		const view = fakeView(schema.nodes.doc.create(null, [p("Title"), p("Text")]), 10);
		const releaseWrite = beginArticleWrite("docs", "docs/article.md");

		await insertVideoFiles(view as unknown as EditorView, [file("a.mp4")], target);
		releaseWrite();
		await settle();
		stopVideoUploadsForNewDocument(view.state, synced());

		expect(trashSavedVideo).not.toHaveBeenCalled();
		expect(toast).not.toHaveBeenCalled();
	});

	test("stays when the new document still shows it", async () => {
		const view = fakeView(schema.nodes.doc.create(null, [p("Title"), p("Text")]), 10);
		const releaseWrite = beginArticleWrite("docs", "docs/article.md");

		await insertVideoFiles(view as unknown as EditorView, [file("a.mp4")], target);
		stopVideoUploadsForNewDocument(view.state, view.state.doc);
		releaseWrite();

		expect(trashSavedVideo).not.toHaveBeenCalled();
	});
});

describe("uploadIntoVideoBlock", () => {
	const video = (path: string) => schema.nodes.video.create({ path });
	const withBlock = (path: string) => {
		const view = fakeView(schema.nodes.doc.create(null, [p("Title"), video(path), p("End")]), 3);
		const blockPos = view.state.doc.child(0).nodeSize;
		const upload = (name: string, getPos = () => blockPos) =>
			uploadIntoVideoBlock(view as unknown as EditorView, getPos, file(name), target);
		return { view, blockPos, upload };
	};

	test("the block shows the upload while the file is saving, wherever the block is moved meanwhile", async () => {
		const { view, blockPos, upload } = withBlock("");
		let shown: unknown;
		jest.mocked(saveVideoFile).mockImplementationOnce(async () => {
			const block = view.state.doc.nodeAt(blockPos);
			const tr = view.state.tr.delete(blockPos, blockPos + block.nodeSize);
			view.dispatch(tr.insert(tr.doc.content.size, block));
			shown = uploadShownAt(view.state, lastBlockPos(view.state));
			return { path: "./a.mp4", lfs: true, size: null };
		});

		await upload("a.mp4");

		expect(shown).toMatchObject({ name: "a.mp4" });
		expect(blocks(view)).toEqual(["Title", "End", "video:./a.mp4"]);
	});

	test.each([
		["fails", async () => null],
		["throws", async () => Promise.reject(new Error("the chunk is gone"))],
	])("a save that %s leaves the block as it was", async (_, save) => {
		const { view, upload } = withBlock("./old.mp4");
		jest.mocked(saveVideoFile).mockImplementationOnce(save);

		await upload("a.mp4");

		expect(blocks(view)).toEqual(["Title", "video:./old.mp4", "End"]);
		expect(uploads.getState(view.state).blocks).toEqual([]);
	});

	test("a cancelled save leaves the block as it was and deletes a file saved all the same", async () => {
		const { view, blockPos, upload } = withBlock("./old.mp4");
		jest.mocked(saveVideoFile).mockImplementationOnce(async () => {
			uploadShownAt(view.state, blockPos).onCancel();
			return { path: "./a.mp4", lfs: true, size: null };
		});

		await upload("a.mp4");

		expect(blocks(view)).toEqual(["Title", "video:./old.mp4", "End"]);
		expect(discardSavedVideo).toHaveBeenCalledWith({ path: "./a.mp4", lfs: true, size: null }, target);
	});

	test("the document as saved keeps the block while the picked file is saving into it", async () => {
		const { view, upload } = withBlock("./old.mp4");
		let whileSaving: Node;
		jest.mocked(saveVideoFile).mockImplementationOnce(async () => {
			whileSaving = withoutVideoPlaceholders(view.state);
			return { path: "./a.mp4", lfs: true, size: null };
		});

		await upload("a.mp4");

		expect(blocksOf(whileSaving)).toEqual(["Title", "video:./old.mp4", "End"]);
	});
});
