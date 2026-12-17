import Path from "@core/FileProvider/Path/Path";
import SecurityRules from "@ext/security/logic/SecurityRules";
import chat from "./chat";
import searchCommand from "./searchCommand";

jest.mock("@ext/serach/utils/getAccessibleArticleIds", () => ({ getAccessibleArticleIds: async () => [] }));
jest.mock("@ext/serach/utils/getRestrictedArticleIds", () => ({ getRestrictedArticleIds: async () => [] }));

// A catalog of the workspace: `ctx` gives the catalog as seen in a request, the same object here.
const catalog = (name: string, props: object, behavior: object) => ({
	name,
	props,
	behavior,
	perms: null,
	ctx() {
		return this;
	},
});

const catalogs = new Map([
	["secret", catalog("secret", { hidden: true }, {})],
	["kit", catalog("kit", {}, { unlisted: true })],
	["docs", catalog("docs", {}, {})],
]);

const makeApp = (onSearch: (args: { catalogNames?: Iterable<string> }) => unknown) => ({
	wm: {
		current: () => ({
			getAllCatalogs: () => catalogs,
			getContextlessCatalog: async (name: string) => catalogs.get(name),
		}),
	},
	searcherManager: {
		getSearcher: () => ({ search: async (args) => onSearch(args) }),
		hasChatBotSearcher: () => true,
		getChatBotSearcher: () => ({ search: async (args) => onSearch(args) }),
	},
});

const ctx = { user: null } as never;

describe("Searching every catalog", () => {
	beforeEach(() => {
		jest.spyOn(SecurityRules, "canReadCatalog").mockReturnValue(true);
	});

	test("leaves hidden and unlisted catalogs out of the global search", async () => {
		let searched: string[];
		Reflect.set(
			searchCommand,
			"_app",
			makeApp(({ catalogNames }) => {
				searched = Array.from(catalogNames);
				return [];
			}),
		);

		await searchCommand.do({ ctx, query: undefined });

		expect(searched).toEqual(["docs"]);
	});

	test("leaves hidden and unlisted catalogs out of the chat search, even when asked for by name", async () => {
		const searched: string[][] = [];
		Reflect.set(
			chat,
			"_app",
			makeApp(({ catalogNames }) => {
				searched.push(Array.from(catalogNames));
				return (async function* () {})();
			}),
		);

		await chat.do({ ctx, query: "anything", currentArticle: new Path("docs/a.md") });
		await chat.do({
			ctx,
			query: "anything",
			currentArticle: new Path("docs/a.md"),
			catalogNames: ["secret", "kit", "docs"],
		});

		expect(searched).toEqual([["docs"], ["docs"]]);
	});

	test("finds nothing in a hidden or unlisted catalog asked for by name", async () => {
		const search = jest.fn(async () => []);
		Reflect.set(searchCommand, "_app", makeApp(search));
		const chatSearched: string[][] = [];
		Reflect.set(
			chat,
			"_app",
			makeApp(({ catalogNames }) => {
				chatSearched.push(Array.from(catalogNames));
				return (async function* () {})();
			}),
		);

		expect(await searchCommand.do({ ctx, query: "x", catalogName: "secret" })).toEqual([]);
		expect(await searchCommand.do({ ctx, query: "x", catalogName: "kit" })).toEqual([]);
		await chat.do({ ctx, query: "x", catalogName: "kit", currentArticle: new Path("kit/a.md") });

		expect(search).not.toHaveBeenCalled();
		expect(chatSearched).toEqual([[]]);
	});
});
