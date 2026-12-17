import Path from "@core/FileProvider/Path/Path";
import ResourceUpdater from "@core/Resource/ResourceUpdater";
import type { JSONContent } from "@tiptap/core";

const rewrite = async (tree: JSONContent, from: string, to: string) => {
	const formatter = { render: jest.fn(async () => "") };
	const updater = new ResourceUpdater(
		{ contentLanguage: null } as never,
		{} as never,
		{} as never,
		{ fromArticle: async () => ({}) } as never,
		formatter as never,
		{} as never,
	);
	const rewritten = await Reflect.get(updater, "_rewritten").call(
		updater,
		{},
		tree,
		[new Path(from)],
		(resource: Path) => (resource.value === new Path(from).value ? new Path(to) : null),
	);
	return rewritten.tree;
};

describe("A moved picture of a Markdoc component", () => {
	test("is written at its new place once, even when the new path holds the old one", async () => {
		const tree: JSONContent = {
			type: "doc",
			content: [
				{
					type: "img-h",
					attrs: {
						markupAttrs: { imageFirst: "./a.png", imageSecond: "./b.png" },
						images: ["./a.png", "./b.png"],
					},
				},
			],
		};

		const moved = await rewrite(tree, "./a.png", "../a.png");

		expect(moved.content[0].attrs.markupAttrs).toEqual({ imageFirst: "../a.png", imageSecond: "./b.png" });
	});
});
