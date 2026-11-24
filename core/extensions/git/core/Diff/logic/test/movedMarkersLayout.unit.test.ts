import type { MovedMarker } from "@ext/git/core/Diff/logic/movedMarkers";
import movedMarkersPlugin from "@ext/git/core/Diff/logic/movedMarkersPlugin";
import { Schema } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";

const schema = new Schema({
	nodes: {
		doc: { content: "paragraph+" },
		paragraph: { content: "text*", toDOM: () => ["p", 0] },
		text: {},
	},
});

const mount = (markers: MovedMarker[]) => {
	const place = document.createElement("div");
	document.body.appendChild(place);
	return new EditorView(place, {
		state: EditorState.create({
			schema,
			doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Альфа")])]),
			plugins: [movedMarkersPlugin(() => markers)],
		}),
	});
};

const measuredContent = (measure: jest.SpyInstance, view: EditorView) =>
	measure.mock.contexts.filter((element) => element !== view.dom);

describe("moved markers layout", () => {
	let measure: jest.SpyInstance;
	beforeEach(() => {
		measure = jest.spyOn(Element.prototype, "getBoundingClientRect");
	});
	afterEach(() => {
		measure.mockRestore();
	});

	it("does not measure the content of an editor without moved markers", () => {
		const view = mount([]);

		view.dispatch(view.state.tr.insertText("Бета", 1));

		expect(measuredContent(measure, view)).toEqual([]);
		view.destroy();
	});

	it("measures the content once moved markers are rendered", () => {
		const view = mount([{ pairId: "p1", side: "from", pos: 0, direction: "down", preview: "Альфа" }]);

		expect(measuredContent(measure, view)).not.toEqual([]);
		view.destroy();
	});
});
