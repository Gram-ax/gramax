import SecurityRules from "@ext/security/logic/SecurityRules";
import searchCommand from "./searchCommand";

jest.mock("@ext/serach/utils/getAccessibleArticleIds", () => ({ getAccessibleArticleIds: async () => [] }));
jest.mock("@ext/serach/utils/getRestrictedArticleIds", () => ({ getRestrictedArticleIds: async () => [] }));

const docs = { name: "docs", props: {}, behavior: {}, perms: null, ctx: () => docs };

const found: Record<string, string[]> = {
	эдо: ["/docs/edo-short"],
	"электронный документооборот": ["/docs/edo", "/docs/edo-short"],
};

const catalogs = {
	config: async () => ({}),
	getAllCatalogs: () => new Map([["docs", docs]]),
	getContextlessCatalog: async () => docs,
};

const gesWorkspace = (searchSynonyms: string[][]) => ({ ...catalogs, searchSynonyms: () => searchSynonyms });

const useWorkspace = (workspace: object) => {
	const queries: string[] = [];
	Reflect.set(searchCommand, "_app", {
		wm: { current: () => workspace },
		searcherManager: {
			getSearcher: () => ({
				search: async ({ query }: { query: string }) => {
					queries.push(query);
					return (found[query] ?? []).map((url) => ({ url }));
				},
			}),
		},
	});
	return queries;
};

const ctx = { user: null } as never;

describe("Portal search with the synonym dictionary of GES", () => {
	beforeEach(() => {
		jest.spyOn(SecurityRules, "canReadCatalog").mockReturnValue(true);
	});

	test("finds the articles of a synonym too", async () => {
		const queries = useWorkspace(gesWorkspace([["ЭДО", "электронный документооборот"]]));

		const result = await searchCommand.do({ ctx, query: "эдо" });

		expect(result).toEqual([{ url: "/docs/edo-short" }, { url: "/docs/edo" }]);
		expect(queries).toEqual(["эдо", "электронный документооборот"]);
	});

	test("searches as before without a dictionary", async () => {
		const queries = useWorkspace(gesWorkspace([]));

		const result = await searchCommand.do({ ctx, query: "эдо" });

		expect(result).toEqual([{ url: "/docs/edo-short" }]);
		expect(queries).toEqual(["эдо"]);
	});
});
