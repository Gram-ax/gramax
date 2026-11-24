import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import createImages from "@ext/markdown/elements/image/edit/logic/createImages";
import { EditorState, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

jest.mock("@core-ui/utils/withObjectUrl", () => jest.fn(async () => ({ width: 1600, height: 900 })));
jest.mock("@ext/markdown/elements/image/edit/logic/saveImageFile", () => ({
	// biome-ignore lint/style/useNamingConvention: expected
	__esModule: true,
	storeImageFile: jest.fn(async (file: File) => `./${file.name}`),
	default: jest.fn(async (file: File) => ({ src: `./${file.name}`, width: "1600px", height: "900px" })),
}));

const schema = getSchema();

const viewWith = (
	doc = schema.nodes.doc.create(null, [schema.nodes.paragraph.create(), schema.nodes.paragraph.create()]),
) => {
	const view = {
		state: EditorState.create({ schema, doc, selection: TextSelection.create(doc, 3) }),
		isDestroyed: false,
		dispatch: (tr) => {
			view.state = view.state.apply(tr);
		},
	};
	return view;
};

const png = (name: string) => new File(["x"], name, { type: "image/png" });

const blocks = (view: { state: EditorState }) => {
	const types: string[] = [];
	view.state.doc.forEach((node) => types.push(node.type.name));
	return types;
};

describe("createImages", () => {
	test("puts several images into one gallery in the order they were picked", async () => {
		const view = viewWith();
		await createImages(
			[png("a.png"), png("b.png")],
			view as unknown as EditorView,
			"article",
			{} as ResourceServiceType,
		);

		const gallery = view.state.doc.child(1);
		expect(gallery.type.name).toBe("gallery");
		expect(gallery.content.content.map((item) => item.attrs.src)).toEqual(["./a.png", "./b.png"]);
	});

	test("a captioned image stays a block with its caption when pasted into a line of text", async () => {
		const doc = schema.nodes.doc.create(null, [
			schema.nodes.paragraph.create(),
			schema.nodes.paragraph.create(null, schema.text("after")),
		]);
		const view = viewWith(doc);
		await createImages(
			[png("a.png")],
			view as unknown as EditorView,
			"article",
			{} as ResourceServiceType,
			"A cat",
		);

		const image = view.state.doc.child(1);
		expect(image.type.name).toBe("image");
		expect(image.attrs.title).toBe("A cat");
		expect(view.state.doc.child(2).textContent).toBe("after");
	});

	test("keeps a single image as a plain image", async () => {
		const view = viewWith();
		await createImages([png("a.png")], view as unknown as EditorView, "article", {} as ResourceServiceType);

		expect(blocks(view)).toContain("image");
		expect(blocks(view)).not.toContain("gallery");
	});
});
