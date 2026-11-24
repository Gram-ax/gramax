import applyPageContent from "@components/Article/ArticleUpdater/applyPageContent";
import replaceEditorDocument from "@ext/markdown/core/edit/logic/replaceEditorDocument";
import CopyArticles from "@ext/markdown/elements/copyArticles/copyArticles";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import videoUploads, {
	showVideoSaved,
	trackVideoPlaceholder,
} from "@ext/markdown/elements/video/edit/logic/videoUploads";
import { Editor, type JSONContent, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { toast } from "@ui-kit/Toast";

jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));

const VideoBlock = Node.create({
	name: "video",
	group: "block",
	atom: true,
	addAttributes: () => ({ path: { default: null } }),
	renderHTML: () => ["video-react-component"],
	addProseMirrorPlugins: () => [videoUploads()],
});

const article = (text: string): JSONContent => ({
	type: "doc",
	content: [
		{ type: "paragraph", content: [{ type: "text", text: "Title" }] },
		{ type: "paragraph", content: [{ type: "text", text }] },
	],
});

const withSavingVideo = () => {
	const editor = new Editor({
		element: document.createElement("div"),
		content: article("Body"),
		extensions: [Document.extend({ content: "paragraph block+" }), Paragraph, Text, VideoBlock, CopyArticles],
	});
	const upload = { name: "clip.mp4", size: null, onCancel: jest.fn() };
	const pos = editor.state.doc.content.size;
	const placeholder = editor.schema.nodes.video.create({ path: "" });
	editor.view.dispatch(trackVideoPlaceholder(editor.state.tr.insert(pos, placeholder), pos, upload, []));
	return { editor, upload };
};

afterEach(() => jest.clearAllMocks());

describe.each([
	[
		"replaced after a page read of the same article",
		(editor: Editor, content: JSONContent) => replaceEditorDocument(editor, content, { resetCommentBodies: false }),
	],
	["changed on disk outside the editor", applyPageContent],
])("An article %s", (_, replaceWith) => {
	test("leaves a video whose file is already saved alone", () => {
		const { editor, upload } = withSavingVideo();
		editor.view.dispatch(showVideoSaved(editor.state.tr, upload));

		replaceWith(editor, article("Synced"));

		expect(upload.onCancel).not.toHaveBeenCalled();
		expect(toast).not.toHaveBeenCalled();
	});
});

test("A page read that brings the article as it is on disk leaves its upload saving", () => {
	const { editor, upload } = withSavingVideo();

	replaceEditorDocument(editor, article("Body"), { resetCommentBodies: false });

	expect(upload.onCancel).not.toHaveBeenCalled();
	expect(toast).not.toHaveBeenCalled();
	expect(editor.state.doc.lastChild.type.name).toBe("video");
});
