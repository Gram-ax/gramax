import videoUploads, {
	trackVideoPlaceholder,
	withoutVideoPlaceholders,
} from "@ext/markdown/elements/video/edit/logic/videoUploads";
import { EditorState } from "@tiptap/pm/state";
import { Schema } from "prosemirror-model";
import { isUnchangedContent } from "./isUnchangedContent";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "text*", toDOM: () => ["p", 0] },
		text: {},
	},
});

const docJson = (text: string) => ({
	type: "doc",
	content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const docWith = (text: string) => schema.nodeFromJSON(docJson(text));

test("returns true when incoming content equals current doc", () => {
	expect(isUnchangedContent(docWith("hello"), docJson("hello"))).toBe(true);
});

test("returns false when incoming content differs", () => {
	expect(isUnchangedContent(docWith("hello"), docJson("world"))).toBe(false);
});

test("returns false on malformed content (so the update still applies)", () => {
	expect(isUnchangedContent(docWith("hello"), { type: "nope" })).toBe(false);
});

test("a block still waiting for its video file does not make the saved content differ", () => {
	const videoSchema = new Schema({
		nodes: {
			doc: { content: "block+" },
			paragraph: { group: "block", content: "text*", toDOM: () => ["p", 0] },
			video: { group: "block", atom: true, attrs: { path: { default: "" } } },
			text: {},
		},
	});
	const saved = docJson("hello");
	const empty = EditorState.create({ doc: videoSchema.nodeFromJSON(saved), plugins: [videoUploads()] });
	const end = empty.doc.content.size;
	const tr = empty.tr.insert(end, videoSchema.nodes.video.create());
	const state = empty.apply(trackVideoPlaceholder(tr, end, { name: "a.mp4", size: null, onCancel: () => {} }, []));

	expect(isUnchangedContent(withoutVideoPlaceholders(state), saved)).toBe(true);
});
