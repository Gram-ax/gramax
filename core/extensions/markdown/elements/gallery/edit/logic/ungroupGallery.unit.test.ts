import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import ungroupGallery from "@ext/markdown/elements/gallery/edit/logic/ungroupGallery";
import { EditorState } from "prosemirror-state";

const schema = getSchema();

describe("ungroupGallery", () => {
	test("puts the very same items in place of the gallery", () => {
		const first = schema.nodes.image.create({ src: "./a.png" });
		const second = schema.nodes.image.create({ src: "./b.png" });
		const doc = schema.nodes.doc.create(null, [
			schema.nodes.gallery.create(null, [first, second]),
			schema.nodes.paragraph.create(),
		]);
		const state = EditorState.create({ schema, doc });

		const result = state.apply(ungroupGallery(state.tr, 0)).doc;

		expect(result.child(0)).toBe(first);
		expect(result.child(1)).toBe(second);
		expect(result.child(2).type.name).toBe("paragraph");
	});
});
