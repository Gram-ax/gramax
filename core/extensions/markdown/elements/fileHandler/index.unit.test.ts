import createArticleImages from "@ext/markdown/elements/image/edit/logic/createArticleImages";
import createImages from "@ext/markdown/elements/image/edit/logic/createImages";
import { waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { Schema } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import FileDropHandler from ".";

jest.mock("@ext/markdown/elements/image/edit/logic/createArticleImages", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@ext/markdown/elements/image/edit/logic/createImages", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn().mockResolvedValue(undefined),
}));

test.each([true, false, undefined])(
	"dropped images use the entry point for the title setting: %s",
	async (hasTitle) => {
		jest.clearAllMocks();
		const schema = new Schema({
			nodes: { doc: { content: "paragraph+" }, paragraph: { content: "text*" }, text: {} },
		});
		const doc = schema.nodes.doc.create(null, schema.nodes.paragraph.create());
		const view = { state: EditorState.create({ schema, doc }), dispatch: jest.fn() };
		const resourceService = {};
		const editor = {
			view,
			storage: { editorContext: { hasTitle, resourceService, articleProps: { fileName: "article" } } },
		} as unknown as Editor;
		const file = new File(["x"], "x.png", { type: "image/png" });
		FileDropHandler.options.onDrop(editor, [file], 1);
		const expected = hasTitle === false ? createImages : createArticleImages;
		const other = hasTitle === false ? createArticleImages : createImages;
		await waitFor(() => expect(expected).toHaveBeenCalledWith([file], view, "article", resourceService));
		expect(other).not.toHaveBeenCalled();
	},
);
