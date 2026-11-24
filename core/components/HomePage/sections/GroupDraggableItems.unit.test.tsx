import { DndContext } from "@dnd-kit/core";
import t from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import type { HomeItem } from "../utils/homeLayoutTypes";
import GroupDraggableItems from "./GroupDraggableItems";

jest.mock("../widgets/useHomeGridColumns", () => ({
	useHomeGridColumns: () => ({ cols: 4, isNarrow: false }),
}));
let mockEditMode = true;

jest.mock("../HomeGroupContext", () => ({
	useHomeGroup: () => ({ setIsAnyCardLoading: () => {}, editMode: mockEditMode }),
}));
jest.mock("@components/HomePage/Card", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: ({ name }: { name: string }) => require("react").createElement("span", null, `card ${name}`),
}));
jest.mock("../widgets/DraggableWidget", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: ({ widget, place }: { widget: { id: string }; place: object }) =>
		require("react").createElement("section", { "aria-label": `widget ${widget.id}`, style: place }),
}));

const catalog = (name: string): HomeItem => ({ type: "catalog", name });
const widget = (id: string) =>
	({ type: "widget", id, widget: "html", w: 2, h: 2, props: { html: "" } }) as unknown as HomeItem;

const links = { a: { name: "a" }, b: { name: "b" } } as unknown as Record<string, CatalogLink>;

const section = (items: HomeItem[]) =>
	createElement(
		DndContext,
		null,
		createElement(GroupDraggableItems, { containerKey: "s", items, linkByName: links }),
	);

const renderSection = (items: HomeItem[]) => render(section(items));

const placeOf = (element: HTMLElement) => [element.style.gridColumn, element.style.gridRow];

describe("GroupDraggableItems", () => {
	beforeEach(() => {
		mockEditMode = true;
	});

	test("out of edit mode a widget keeps its node and a catalog is no longer a drag handle", () => {
		const items = [catalog("a"), widget("w")];
		const { rerender } = renderSection(items);
		const widgetNode = screen.getByRole("region", { name: "widget w" });

		mockEditMode = false;
		rerender(section(items));

		expect(screen.getByRole("region", { name: "widget w" })).toBe(widgetNode);
		expect(screen.queryByRole("button", { name: "card a" })).toBeNull();
		expect(screen.getByText("card a")).toBeTruthy();
	});

	test("every item stands at its explicit place", () => {
		renderSection([catalog("a"), widget("w"), catalog("b")]);

		expect(placeOf(screen.getByRole("button", { name: "card a" }))).toEqual(["1 / span 1", "1 / span 2"]);
		expect(placeOf(screen.getByRole("region", { name: "widget w" }))).toEqual(["2 / span 2", "1 / span 2"]);
		expect(placeOf(screen.getByRole("button", { name: "card b" }))).toEqual(["4 / span 1", "1 / span 2"]);
	});

	test("a catalog without a link is not drawn, and the next item takes its place", () => {
		renderSection([catalog("a"), catalog("gone"), catalog("b")]);

		expect(screen.queryByText("card gone")).toBeNull();
		expect(placeOf(screen.getByRole("button", { name: "card b" }))).toEqual(["2 / span 1", "1 / span 2"]);
	});

	test("an empty section shows its box across the whole row, one card tall", () => {
		renderSection([]);

		const box = screen.getByText(t("empty-section-title")).parentElement as HTMLElement;
		expect(placeOf(box)).toEqual(["1 / -1", "span 2"]);
	});

	test("a section of catalogs without links shows the empty box", () => {
		renderSection([catalog("gone")]);

		expect(screen.getByText(t("empty-section-title"))).toBeTruthy();
	});
});
