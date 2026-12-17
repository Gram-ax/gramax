import { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import SecurityRules from "@ext/security/logic/SecurityRules";
import searchCommand from "./searchCommand";

const article = (path: string, month: string) => ({
	type: ItemType.article,
	ref: { path: { value: path } },
	props: { properties: [{ id: "month", value: [month] }] },
});

const items = [article("board/august.md", "Август"), article("board/july.md", "Июль")];

// A view lists the values it hides: "Август" hides July.
const august: CatalogView = {
	id: "august",
	name: "Август",
	filters: [{ id: "month", value: ["Июль"] }],
	properties: [],
};

jest.mock("@ext/serach/utils/getAccessibleArticleIds", () => ({
	getAccessibleArticleIds: async () => ["board/august.md", "board/july.md"],
}));

const board = {
	name: "board",
	props: { filterProperty: "month" },
	behavior: {},
	perms: null,
	customProviders: { viewProvider: { getLoadedViewById: (id: string) => (id === august.id ? august : null) } },
	getItems: () => items,
	ctx: Catalog.prototype.ctx,
};

// A catalog still being cloned is listed, but has no catalog to read yet.
const cloning = { name: "cloning", props: {}, behavior: {}, perms: null };

let searchedViews: Record<string, CatalogView>;

const searchedPaths = async (viewId: Record<string, string>, catalogName?: string) => {
	let searched: string[] = [];
	Reflect.set(searchCommand, "_app", {
		wm: {
			current: () => ({
				getAllCatalogs: () =>
					new Map([
						["board", board],
						["cloning", cloning],
					]),
				getContextlessCatalog: async (name: string) => (name === "board" ? board : undefined),
			}),
		},
		searcherManager: {
			getSearcher: () => ({
				search: async ({
					articleRefPaths,
					catalogViews,
				}: {
					articleRefPaths: Set<string>;
					catalogViews: Record<string, CatalogView>;
				}) => {
					searched = Array.from(articleRefPaths);
					searchedViews = catalogViews;
					return [];
				},
			}),
		},
	});
	const ctx = { user: null, viewId, cookie: { set: () => {}, remove: () => {} } } as never;
	await searchCommand.do({ ctx, query: undefined, catalogName });
	return searched;
};

describe("Search with a catalog view applied", () => {
	test.each(["board", undefined])("passes the active view to text search for scope %s", async (catalogName) => {
		jest.spyOn(SecurityRules, "canReadCatalog").mockReturnValue(true);
		const viewIds = { board: "august" };
		await searchedPaths(viewIds, catalogName);
		expect(searchedViews).toEqual({ board: august });
		expect(viewIds).toEqual({ board: "august" });
	});
	beforeEach(() => {
		jest.spyOn(SecurityRules, "canReadCatalog").mockReturnValue(true);
	});

	test("searching in the catalog finds only the articles the view shows", async () => {
		expect(await searchedPaths({ board: "august" }, "board")).toEqual(["board/august.md"]);
	});

	test("searching every catalog leaves out the articles the view hides", async () => {
		expect(await searchedPaths({ board: "august" })).toEqual(["board/august.md"]);
	});

	test("searching every catalog works while another catalog is being cloned", async () => {
		expect(await searchedPaths({})).toEqual(["board/august.md", "board/july.md"]);
	});

	test("without a view the whole catalog is searched", async () => {
		expect(await searchedPaths({}, "board")).toEqual(["board/august.md", "board/july.md"]);
	});
});
