import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { renderHook } from "@testing-library/react";
import type { HomeItem } from "../utils/homeLayoutTypes";
import { useSectionPlaces } from "./useSectionPlaces";

let mockCols = 4;
jest.mock("../widgets/useHomeGridColumns", () => ({
	useHomeGridColumns: () => ({ cols: mockCols, isNarrow: mockCols === 2 }),
}));

const catalog = (name: string): HomeItem => ({ type: "catalog", name });
const widget = (id: string, kind: string, w: number, h: number) =>
	({ type: "widget", id, widget: kind, w, h, props: {} }) as unknown as HomeItem;

const links = { a: {}, b: {}, c: {} } as unknown as Record<string, CatalogLink>;

const placesOf = (items: HomeItem[], cols = 4) => {
	mockCols = cols;
	const { result } = renderHook(() => useSectionPlaces(items, links));
	return result.current.map(({ item, place }) => [
		item.type === "catalog" ? item.name : item.type === "widget" ? item.id : item.type,
		place.gridColumn,
		place.gridRow,
	]);
};

describe("useSectionPlaces", () => {
	test("writes out the place the grid's auto-placement would give each item", () => {
		expect(placesOf([catalog("a"), widget("w", "html", 2, 2), catalog("b")])).toEqual([
			["a", "1 / span 1", "1 / span 2"],
			["w", "2 / span 2", "1 / span 2"],
			["b", "4 / span 1", "1 / span 2"],
		]);
	});

	test("a widget that does not fit into the rest of the row starts the next one", () => {
		expect(placesOf([catalog("a"), catalog("b"), catalog("c"), widget("w", "html", 2, 2)])).toEqual([
			["a", "1 / span 1", "1 / span 2"],
			["b", "2 / span 1", "1 / span 2"],
			["c", "3 / span 1", "1 / span 2"],
			["w", "1 / span 2", "3 / span 2"],
		]);
	});

	test("a catalog without a link takes no place", () => {
		expect(placesOf([catalog("a"), catalog("gone"), catalog("b")])).toEqual([
			["a", "1 / span 1", "1 / span 2"],
			["b", "2 / span 1", "1 / span 2"],
		]);
	});

	test("on a narrow grid a full-width text block keeps its height", () => {
		expect(placesOf([widget("note", "content", 4, 2), catalog("a")], 2)).toEqual([
			["note", "1 / span 2", "1 / span 2"],
			["a", "1 / span 1", "3 / span 2"],
		]);
	});
});
