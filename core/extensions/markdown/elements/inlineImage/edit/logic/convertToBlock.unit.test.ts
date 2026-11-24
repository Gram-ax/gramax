import { Schema } from "@tiptap/pm/model";
import { EditorState, NodeSelection } from "@tiptap/pm/state";
import { convertInlineImageToBlock } from "./convertToBlock";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		text: { group: "inline" },
		paragraph: { group: "block", content: "inline*" },
		image: { group: "block", attrs: { src: {}, alt: { default: null }, title: { default: null } } },
		inlineImage: {
			inline: true,
			group: "inline",
			attrs: { src: {}, alt: { default: null }, title: { default: null } },
		},
	},
});

test("converting an inline image preserves the file and splits its paragraph", () => {
	const attrs = { src: "picture.png", alt: "diagram", title: "Caption" };
	const doc = schema.node(
		"doc",
		null,
		schema.node("paragraph", null, [
			schema.text("before"),
			schema.node("inlineImage", attrs),
			schema.text("after"),
		]),
	);
	let state = EditorState.create({ doc, selection: NodeSelection.create(doc, 7) });
	expect(
		convertInlineImageToBlock(state, (tr) => {
			state = state.apply(tr);
		}),
	).toBe(true);
	expect(state.doc.toJSON()).toEqual({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "before" }] },
			{ type: "image", attrs },
			{ type: "paragraph", content: [{ type: "text", text: "after" }] },
		],
	});
	expect(state.selection).toBeInstanceOf(NodeSelection);
	expect((state.selection as NodeSelection).node.type.name).toBe("image");
});
