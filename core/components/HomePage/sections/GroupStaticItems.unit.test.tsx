import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import type { HomeItem } from "../utils/homeLayoutTypes";
import GroupStaticItems from "./GroupStaticItems";

jest.mock("../widgets/useHomeGridColumns", () => ({
	useHomeGridColumns: () => ({ cols: 4, isNarrow: false }),
}));
jest.mock("../HomeGroupContext", () => ({
	useHomeGroup: () => ({ setIsAnyCardLoading: () => {}, onOpenFolder: () => {} }),
}));
jest.mock("@components/HomePage/Card", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: ({ name }: { name: string }) => require("react").createElement("span", null, `card ${name}`),
}));
jest.mock("@components/HomePage/folders/Folder", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: ({ folder }: { folder: { title: string } }) =>
		require("react").createElement("span", null, `folder ${folder.title}`),
}));
jest.mock("../widgets/StaticWidget", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: ({ item, place }: { item: { id: string }; place: object }) =>
		require("react").createElement("section", { "aria-label": `widget ${item.id}`, style: place }),
}));

const catalog = (name: string): HomeItem => ({ type: "catalog", name });
const widget = (id: string) =>
	({ type: "widget", id, widget: "html", w: 2, h: 2, props: { html: "" } }) as unknown as HomeItem;
const folder: HomeItem = { type: "folder", id: "f", title: "Guides", items: [] };

const links = { a: {}, b: {} } as unknown as Record<string, CatalogLink>;

const placeOf = (element: HTMLElement) => [element.style.gridColumn, element.style.gridRow];
const placeOfText = (text: string) => placeOf(screen.getByText(text).parentElement as HTMLElement);

describe("GroupStaticItems", () => {
	test("draws the same explicit places as the edit mode", () => {
		render(
			createElement(GroupStaticItems, {
				items: [catalog("a"), widget("w"), folder, catalog("b")],
				linkByName: links,
			}),
		);

		expect(placeOfText("card a")).toEqual(["1 / span 1", "1 / span 2"]);
		expect(placeOf(screen.getByRole("region", { name: "widget w" }))).toEqual(["2 / span 2", "1 / span 2"]);
		expect(placeOfText("folder Guides")).toEqual(["4 / span 1", "1 / span 2"]);
		expect(placeOfText("card b")).toEqual(["1 / span 1", "3 / span 2"]);
	});

	test("a catalog without a link is not drawn and takes no place", () => {
		render(createElement(GroupStaticItems, { items: [catalog("gone"), catalog("b")], linkByName: links }));

		expect(screen.queryByText("card gone")).toBeNull();
		expect(placeOfText("card b")).toEqual(["1 / span 1", "1 / span 2"]);
	});
});
