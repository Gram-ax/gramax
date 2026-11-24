import { randomUUID } from "node:crypto";
import { UNCATEGORIZED_ID } from "../utils/homeLayoutTypes";
import { selectHomeSections, useHomepageLayoutStore } from "./homepageLayoutStore";

const textDocument = (text: string) => ({
	type: "doc",
	content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const widget = (id: string, extra: object = {}) => ({
	type: "widget",
	id,
	widget: "content",
	w: 1,
	h: 2,
	props: { document: textDocument("start") },
	...extra,
});

const seedPersonal = () =>
	useHomepageLayoutStore.setState({
		activeView: "personal",
		editScope: "personal",
		editSnapshot: { sections: [] },
		views: {
			global: { sections: [] },
			personal: {
				sections: [{ id: UNCATEGORIZED_ID, items: [widget("shared", { shared: true }), widget("own")] }],
			},
		},
		history: [],
		future: [],
		selectedWidget: null,
		widgetResize: null,
	} as never);

const store = () => useHomepageLayoutStore.getState();

const item = (id: string) =>
	selectHomeSections(store())
		.flatMap((section) => section.items)
		.find((candidate) => candidate.type === "widget" && candidate.id === id);

beforeAll(() => {
	globalThis.crypto.randomUUID = randomUUID as typeof globalThis.crypto.randomUUID;
});

describe("a shared widget in the personal view", () => {
	beforeEach(seedPersonal);

	test("is not selected", () => {
		store().selectWidget("shared");

		expect(store().selectedWidget).toBeNull();
	});

	test("keeps its props when updated", () => {
		store().updateWidget("shared", { widget: "content", props: { document: textDocument("changed") } });

		expect(item("shared")).toMatchObject({ props: { document: textDocument("start") } });
		expect(store().history).toHaveLength(0);
	});

	test("is not removed", () => {
		store().removeWidget("shared");

		expect(item("shared")).toBeDefined();
	});

	test("keeps its size when resized", () => {
		store().beginWidgetResize();
		store().resizeWidgetLive("shared", [2, 4], 4, () => true);

		expect(item("shared")).toMatchObject({ w: 1, h: 2 });
	});

	test("a widget of the user is edited as before", () => {
		store().updateWidget("own", { widget: "content", props: { document: textDocument("changed") } });

		expect(item("own")).toMatchObject({ props: { document: textDocument("changed") } });
	});
});

describe("saving the shared view without a personal one", () => {
	test("hands the personal view the widgets marked shared", () => {
		useHomepageLayoutStore.setState({
			activeView: "global",
			editScope: "global",
			editSnapshot: { sections: [] },
			hasPersonalOverride: false,
			views: {
				global: { sections: [{ id: UNCATEGORIZED_ID, items: [widget("w1")] }] },
				personal: { sections: [] },
			},
		} as never);

		store().commitEdit();

		expect(store().views.personal.sections[0].items[0]).toMatchObject({ id: "w1", shared: true });
		expect(store().views.global.sections[0].items[0]).not.toHaveProperty("shared");
	});
});
