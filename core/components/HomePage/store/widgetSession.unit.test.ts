import { randomUUID } from "node:crypto";
import { act } from "@testing-library/react";
import { type HomeSections, UNCATEGORIZED_ID } from "../utils/homeLayoutTypes";
import { selectHomeSections, useHomepageLayoutStore } from "./homepageLayoutStore";

const props = { title: "start", document: { type: "doc", content: [] } };

const linksWidget = (id: string) => ({ type: "widget", id, widget: "content", w: 1, h: 2, props });

const seed = () =>
	useHomepageLayoutStore.setState({
		activeView: "global",
		editScope: "global",
		editSnapshot: { sections: [] },
		views: {
			global: { sections: [{ id: UNCATEGORIZED_ID, items: [linksWidget("w1"), linksWidget("w2")] }] },
			personal: { sections: [] },
		},
		history: [],
		future: [],
		selectedWidget: null,
		widgetEdit: null,
		widgetResize: null,
	} as never);

const store = () => {
	const state = useHomepageLayoutStore.getState();
	return {
		...state,
		selectWidget(id: string) {
			state.selectWidget(id);
			state.beginWidgetEdit(id);
		},
		deselectWidget() {
			if (state.widgetEdit) state.endWidgetEdit(state.widgetEdit.id);
			state.deselectWidget();
		},
		updateWidget(id: string, patch: Partial<typeof props>) {
			state.updateWidget(id, { widget: "content", props: patch });
		},
	};
};

const titleOf = (id: string) =>
	(
		selectHomeSections(useHomepageLayoutStore.getState())
			.flatMap((s) => s.items)
			.find((item) => item.type === "widget" && item.id === id) as never as { props: { title: string } }
	).props.title;

beforeAll(() => {
	globalThis.crypto.randomUUID = randomUUID as typeof globalThis.crypto.randomUUID;
});

test("commit clears undo history while preserving document snapshots and the other view", () => {
	seed();
	const sections: HomeSections = [
		{
			id: UNCATEGORIZED_ID,
			items: [
				{
					type: "widget",
					widget: "content",
					id: "text",
					w: 2,
					h: 4,
					props: {
						document: { type: "doc", content: [{ type: "image", attrs: { src: "used" } }] },
					},
				},
			],
		},
	];
	const snapshot = { sections };
	useHomepageLayoutStore.setState({
		views: { global: snapshot, personal: snapshot },
		hasPersonalOverride: true,
		history: [snapshot],
		future: [snapshot],
	});
	store().commitEdit();
	const state = useHomepageLayoutStore.getState();
	const widget = state.views.global.sections[0].items[0];
	if (widget.type !== "widget" || widget.widget !== "content") throw new Error("Missing content widget");
	expect(widget.props.document).toEqual({ type: "doc", content: [{ type: "image", attrs: { src: "used" } }] });
	expect(state.views.personal).toBe(snapshot);
	expect(state.history).toEqual([]);
	expect(state.future).toEqual([]);
	expect(state.editScope).toBeNull();
	const original = sections[0].items[0];
	if (original.type !== "widget" || original.widget !== "content") throw new Error("Missing original widget");
	expect(original.props.document).toBe(widget.props.document);
});

describe("explicit widget edit sessions (Ctrl+Z)", () => {
	beforeEach(seed);

	test.each([49, 50, 51])("groups edits after %i earlier history steps", (steps) => {
		for (let index = 0; index < steps; index++) store().updateWidget("w1", { title: `step ${index}` });
		const before = titleOf("w1");
		store().selectWidget("w1");
		store().updateWidget("w1", { title: before });
		expect(store().widgetEdit?.historyPushed).toBe(false);

		for (const title of ["a", "ab", "abc"]) store().updateWidget("w1", { title });
		expect(store().history).toHaveLength(50);
		expect(store().widgetEdit?.historyPushed).toBe(true);
		store().undo();
		expect(titleOf("w1")).toBe(before);
		useHomepageLayoutStore.getState().redo();
		expect(titleOf("w1")).toBe("abc");
	});

	test("selection alone does not group updates", () => {
		useHomepageLayoutStore.getState().selectWidget("w1");
		store().updateWidget("w1", { title: "a" });
		store().updateWidget("w1", { title: "b" });
		expect(store().history).toHaveLength(2);
		expect(store().widgetEdit).toBeNull();
	});

	test("an intervening layout change separates edits without losing undo", () => {
		store().selectWidget("w1");
		store().updateWidget("w1", { title: "a" });
		store().addGroup();
		store().updateWidget("w1", { title: "b" });
		store().undo();
		expect(titleOf("w1")).toBe("a");
		expect(store().history).toHaveLength(2);
	});

	test("undo after text, resize and text keeps the resize as a separate step", () => {
		store().selectWidget("w1");
		store().updateWidget("w1", { title: "first" });
		store().beginWidgetResize();
		store().resizeWidgetLive("w1", [2, 2], 4, () => true);
		store().endWidgetResize();
		store().updateWidget("w1", { title: "second" });

		store().undo();
		expect(titleOf("w1")).toBe("first");
		expect(
			selectHomeSections(useHomepageLayoutStore.getState())[0].items.find(
				(item) => item.type === "widget" && item.id === "w1",
			),
		).toMatchObject({ w: 2 });
		store().undo();
		expect(titleOf("w1")).toBe("first");
		expect(
			selectHomeSections(useHomepageLayoutStore.getState())[0].items.find(
				(item) => item.type === "widget" && item.id === "w1",
			),
		).toMatchObject({ w: 1 });
		store().undo();
		expect(titleOf("w1")).toBe("start");
	});

	test("editing after undo and redo creates a new history step", () => {
		store().selectWidget("w1");
		store().updateWidget("w1", { title: "a" });
		store().undo();
		store().redo();
		store().updateWidget("w1", { title: "b" });
		store().undo();
		expect(titleOf("w1")).toBe("a");
	});

	test("every edit of the selected widget goes into one history step", () => {
		act(() => store().selectWidget("w1"));
		act(() => store().updateWidget("w1", { ...props, title: "a" }));
		act(() => store().updateWidget("w1", { ...props, title: "ab" }));
		act(() => store().updateWidget("w1", { ...props, title: "abc" }));

		expect(store().history).toHaveLength(1);
	});

	test("undo returns the widget to how it was when it was selected", () => {
		act(() => store().selectWidget("w1"));
		act(() => store().updateWidget("w1", { ...props, title: "a" }));
		act(() => store().updateWidget("w1", { ...props, title: "abc" }));
		act(() => store().undo());

		expect(titleOf("w1")).toBe("start");
	});

	test("selecting the selected widget again keeps its history step", () => {
		act(() => store().selectWidget("w1"));
		act(() => store().updateWidget("w1", { ...props, title: "a" }));
		act(() => store().selectWidget("w1"));
		act(() => store().updateWidget("w1", { ...props, title: "ab" }));

		expect(store().history).toHaveLength(1);
	});

	test("a widget selected after deselecting starts a new history step", () => {
		act(() => store().selectWidget("w1"));
		act(() => store().updateWidget("w1", { ...props, title: "a" }));
		act(() => store().deselectWidget());
		act(() => store().selectWidget("w1"));
		act(() => store().updateWidget("w1", { ...props, title: "b" }));

		expect(store().history).toHaveLength(2);
	});

	test("selecting another widget starts a new history step", () => {
		act(() => store().selectWidget("w1"));
		act(() => store().updateWidget("w1", { ...props, title: "a" }));
		act(() => store().selectWidget("w2"));
		act(() => store().updateWidget("w2", { ...props, title: "b" }));

		expect(store().history).toHaveLength(2);
	});

	test("each edit of a widget that is not selected is a history step of its own", () => {
		act(() => store().updateWidget("w1", { ...props, title: "a" }));
		act(() => store().updateWidget("w1", { ...props, title: "ab" }));

		expect(store().history).toHaveLength(2);
		expect(store().selectedWidget).toBeNull();
	});

	test("removing the selected widget deselects it", () => {
		act(() => store().selectWidget("w1"));
		act(() => store().removeWidget("w1"));

		expect(store().selectedWidget).toBeNull();
	});

	test.each(["commitEdit", "cancelEdit"] as const)("%s deselects the widget", (leave) => {
		act(() => store().selectWidget("w1"));
		act(() => store()[leave]());

		expect(store().selectedWidget).toBeNull();
	});

	test("addWidget puts the new widget at the end of uncategorized and leaves it unselected", () => {
		let id = "";
		act(() => {
			id = store().addWidget("content");
		});
		const items =
			selectHomeSections(useHomepageLayoutStore.getState()).find((s) => s.id === UNCATEGORIZED_ID)?.items ?? [];

		expect(id).toBeTruthy();
		expect(items.at(-1)).toMatchObject({ id });
		expect(store().selectedWidget).toBeNull();
	});
});

describe("live resize", () => {
	const drawn = () => true;
	const html = (id: string, w: number) => ({
		type: "widget",
		id,
		widget: "html",
		w,
		h: 2,
		props: { html: "" },
	});
	const ids = () =>
		selectHomeSections(useHomepageLayoutStore.getState())[0].items.map((item) =>
			item.type === "catalog" ? item.name : `${item.id} ${item.type === "widget" ? item.w : ""}`,
		);

	beforeEach(seed);

	test("reflows on every snap but is one history step", () => {
		act(() => {
			useHomepageLayoutStore.setState({
				views: {
					global: { sections: [{ id: UNCATEGORIZED_ID, items: [html("e1", 2)] }] },
					personal: { sections: [] },
				},
			} as never);
		});
		act(() => store().beginWidgetResize());
		act(() => store().resizeWidgetLive("e1", [4, 2], 4, drawn));
		act(() => store().resizeWidgetLive("e1", [4, 4], 4, drawn));
		act(() => store().resizeWidgetLive("e1", [2, 4], 4, drawn));
		act(() => store().endWidgetResize());

		const widget = selectHomeSections(useHomepageLayoutStore.getState())[0].items[0] as never as {
			w: number;
			h: number;
		};
		expect([widget.w, widget.h]).toEqual([2, 4]);
		expect(store().history).toHaveLength(1);
	});

	test("shrinking back puts back the items growing moved", () => {
		act(() => {
			useHomepageLayoutStore.setState({
				views: {
					global: {
						sections: [{ id: UNCATEGORIZED_ID, items: [{ type: "catalog", name: "a" }, html("e1", 2)] }],
					},
					personal: { sections: [] },
				},
			} as never);
		});
		act(() => store().beginWidgetResize());
		act(() => store().resizeWidgetLive("e1", [4, 2], 4, drawn));
		expect(ids()).toEqual(["e1 4", "a"]);
		act(() => store().resizeWidgetLive("e1", [2, 2], 4, drawn));
		act(() => store().endWidgetResize());

		expect(ids()).toEqual(["a", "e1 2"]);
		expect(store().history).toHaveLength(0);
	});
});
