import { render } from "@testing-library/react";
import { createElement } from "react";
import type { HomeItem, HomeSections } from "../utils/homeLayoutTypes";
import MeasureDropTargetsOnReflow from "./MeasureDropTargetsOnReflow";

const mockMeasure = jest.fn();
let mockActive: { id: string } | null = null;

jest.mock("@dnd-kit/core", () => ({
	useDndContext: () => ({ active: mockActive, measureDroppableContainers: mockMeasure }),
}));

const catalog = (name: string): HomeItem => ({ type: "catalog", name });
const folder = (id: string) => ({ type: "folder", id, title: id, items: [] }) as unknown as HomeItem;
const widget = (id: string) =>
	({ type: "widget", id, widget: "html", w: 2, h: 2, props: { html: "" } }) as unknown as HomeItem;

const layout = (...items: HomeItem[]): HomeSections => [{ id: "s", items }];

const measuredAfter = (from: HomeSections, to: HomeSections) => {
	const { rerender } = render(createElement(MeasureDropTargetsOnReflow, { layout: from }));
	mockMeasure.mockClear();
	rerender(createElement(MeasureDropTargetsOnReflow, { layout: to }));
	return mockMeasure.mock.calls;
};

describe("MeasureDropTargetsOnReflow", () => {
	beforeEach(() => {
		mockActive = null;
		mockMeasure.mockClear();
	});

	test("a reflow during a drag re-measures the catalogs and folders, not the widgets", () => {
		mockActive = { id: "card:a" };

		const calls = measuredAfter(
			layout(catalog("a"), folder("f"), widget("w"), catalog("b")),
			layout(folder("f"), widget("w"), catalog("a"), catalog("b")),
		);

		expect(calls).toEqual([[["folder:f", "card:a", "card:b"]]]);
	});

	test("a drag frame that leaves the layout as it was measures nothing", () => {
		mockActive = { id: "card:a" };
		const same = layout(catalog("a"), catalog("b"));

		expect(measuredAfter(same, same)).toEqual([]);
	});

	test("a layout change outside a drag measures nothing", () => {
		expect(measuredAfter(layout(catalog("a"), catalog("b")), layout(catalog("b"), catalog("a")))).toEqual([]);
	});
});
