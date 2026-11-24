import { storeImageFile } from "@ext/markdown/elements/image/edit/logic/saveImageFile";
import useVideoCoverFile from "@ext/markdown/elements/video/edit/logic/useVideoCoverFile";
import { act, renderHook } from "@testing-library/react";
import { Editor, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import type { ChangeEvent } from "react";

const mockDeleteResource = jest.fn(async (_src: string) => undefined);

jest.mock("@core-ui/ContextServices/ResourceService/ResourceService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		value: { id: "article", deleteResource: (src: string) => mockDeleteResource(src) },
	},
}));

jest.mock("@core-ui/ContextServices/ArticleProps", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { fileName: "article" } },
}));

jest.mock("@ext/markdown/elements/image/edit/logic/saveImageFile", () => ({ storeImageFile: jest.fn() }));

const VideoBlock = Node.create({
	name: "video",
	group: "block",
	atom: true,
	addAttributes: () => ({ path: { default: null }, cover: { default: null } }),
	parseHTML: () => [{ tag: "video-block" }],
	renderHTML: ({ HTMLAttributes }) => ["video-block", HTMLAttributes],
});

const open = () => {
	const editor = new Editor({
		element: document.createElement("div"),
		content: { type: "doc", content: [{ type: "video", attrs: { path: "./clip.mp4" } }] },
		extensions: [Document.extend({ content: "block+" }), Text, VideoBlock],
	});
	const { result } = renderHook(() => useVideoCoverFile({ editor, getPos: () => 0 }));
	let finishSave: (cover: string) => void;
	jest.mocked(storeImageFile).mockReturnValueOnce(new Promise((resolve) => (finishSave = resolve)));
	const file = new File(["png"], "shot.png", { type: "image/png" });
	const input = { files: [file], value: "" };
	const picked = result.current.inputProps.onChange({
		currentTarget: input,
	} as unknown as ChangeEvent<HTMLInputElement>);
	const block = () => editor.state.doc.firstChild;
	return {
		editor,
		hook: result.current,
		block,
		save: (cover: string) =>
			act(async () => {
				finishSave(cover);
				await picked;
			}),
	};
};

beforeEach(() => mockDeleteResource.mockClear());

describe("A cover picked while its block changes", () => {
	test("is dropped when the cover is deleted before its file is saved", async () => {
		const { hook, block, save } = open();

		act(() => hook.remove());
		await save("./article.png");

		expect(block().attrs.cover).toBeNull();
		expect(mockDeleteResource).toHaveBeenCalledWith("./article.png");
	});

	test("is dropped when the block's video becomes a link before its file is saved", async () => {
		const { editor, block, save } = open();

		editor.view.dispatch(editor.state.tr.setNodeAttribute(0, "path", "https://youtu.be/abc"));
		await save("./article.png");

		expect(block().attrs.cover).toBeNull();
		expect(mockDeleteResource).toHaveBeenCalledWith("./article.png");
	});

	test("lands on the block when nothing changed meanwhile", async () => {
		const { block, save } = open();

		await save("./article.png");

		expect(block().attrs.cover).toBe("./article.png");
		expect(mockDeleteResource).not.toHaveBeenCalled();
	});
});
