import type { CatalogSummary } from "@ext/workspace/UnintializedWorkspace";
import { act, render, screen } from "@testing-library/react";
import { Command, CommandEmpty, CommandList } from "@ui-kit/Command";
import { createElement } from "react";
import { LinkMenuCatalogChooser } from "./LinkMenuChoosers";

let mockCatalogs: Partial<CatalogSummary>[] = [];

jest.mock("@core-ui/hooks/useApi", () => ({
	useApi: () => ({ call: async () => mockCatalogs }),
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: { current: () => ({ path: "workspace" }) },
}));

// The link menu renders the chooser this way: cmdk filtering off, its own "no results" next to the groups.
const renderChooser = (searchValue = "") =>
	// the catalog list arrives asynchronously; an empty menu is only telling once it has
	act(async () => {
		render(
			createElement(
				Command,
				{ shouldFilter: false },
				createElement(
					CommandList,
					null,
					createElement(CommandEmpty, null, "No results"),
					createElement(LinkMenuCatalogChooser, {
						catalogName: null,
						searchValue,
						setCatalogName: jest.fn(),
					}),
				),
			),
		);
	});

describe("LinkMenuCatalogChooser", () => {
	beforeAll(() => {
		Element.prototype.scrollIntoView ??= jest.fn();
	});

	test("without catalogs the menu says there are no results and shows no catalogs heading", async () => {
		mockCatalogs = [];
		await renderChooser();

		expect(screen.getByText("No results")).toBeTruthy();
		expect(screen.queryByText("Catalogs")).toBeNull();
	});

	test("a search that finds no catalog leaves no catalogs heading either", async () => {
		mockCatalogs = [{ name: "handbook", title: "Handbook" }];
		await renderChooser("zzz");

		expect(screen.getByText("No results")).toBeTruthy();
		expect(screen.queryByText("Catalogs")).toBeNull();
	});

	test("catalogs are listed under their heading", async () => {
		mockCatalogs = [{ name: "handbook", title: "Handbook" }];
		await renderChooser();

		expect(screen.getByText("Handbook")).toBeTruthy();
		expect(screen.getByText("Catalogs")).toBeTruthy();
		expect(screen.queryByText("No results")).toBeNull();
	});
});
