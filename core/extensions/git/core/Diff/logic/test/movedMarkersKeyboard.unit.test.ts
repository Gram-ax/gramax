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

const MARKERS: MovedMarker[] = [
	{ pairId: "p1", side: "from", pos: 0, direction: "down", preview: "Альфа" },
	{ pairId: "p1", side: "to", pos: 7, direction: "down", preview: "Альфа" },
];

const mount = () => {
	const place = document.createElement("div");
	document.body.appendChild(place);
	const view = new EditorView(place, {
		state: EditorState.create({
			schema,
			doc: schema.node("doc", null, [
				schema.node("paragraph", null, [schema.text("Бета")]),
				schema.node("paragraph", null, [schema.text("Альфа")]),
			]),
			plugins: [movedMarkersPlugin(() => MARKERS)],
		}),
	});
	// jsdom has no layout: coordsAtPos would throw on a missing getClientRects.
	view.coordsAtPos = () => ({ top: 0, bottom: 0, left: 0, right: 0 });
	return view;
};

describe("moved marker keyboard", () => {
	it("jumps to the pair on Enter without editing the document", () => {
		const scrollTo = jest.spyOn(window, "scrollTo").mockImplementation(() => undefined);
		const view = mount();
		const doc = view.state.doc;
		const marker = view.dom.querySelector('.diff-moved-marker[data-side="from"]') as HTMLElement;

		const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
		marker.dispatchEvent(event);

		expect(event.defaultPrevented).toBe(true);
		expect(scrollTo).toHaveBeenCalled();
		expect(view.dom.querySelector('.diff-moved-marker[data-side="to"]')?.classList).toContain("diff-moved-target");
		expect(view.state.doc).toBe(doc);
		view.destroy();
		scrollTo.mockRestore();
	});
});
