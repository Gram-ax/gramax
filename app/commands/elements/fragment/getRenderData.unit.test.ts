import Path from "@core/FileProvider/Path/Path";
import { RwLock } from "@core/utils/rwlock";
import ArticleScopes, { type ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import Permission from "@ext/security/logic/Permission/Permission";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import getRenderData from "./getRenderData";

type Args = Parameters<typeof getRenderData.do>[0];

class Stranger extends User {
	override get type() {
		return "enterprise" as const;
	}
}

const docsReader = () => {
	const user = new Stranger();
	user.addCatalogPermission("docs", readPermission);
	return user;
};

const fragment = {
	ref: { path: new Path("tools/fragments/qqqq.md") },
	getTitle: () => "Qqqq",
	parsedContent: RwLock.store({
		tree: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Qqqq text" }] }] },
		dependencies: {
			list: [{ kind: "article", key: "tools/fragments/qqqq.md", fingerprint: "qqqq" }],
			complete: true,
		},
	}),
	beginParse: () => () => {},
	isParseStale: () => false,
};

const renderFor = async (user: User, owner: "tools" | "docs") => {
	const tools = { name: "tools", perms: new Permission([]), props: {}, getPathname: async () => null };
	const articleScopes = new ArticleScopes();
	const catalog = {
		name: "docs",
		perms: new Permission([]),
		props: {},
		getPathname: async () => null,
		articleScopes,
		customProviders: { fragmentProvider: { getArticle: (id: string) => (id === "own" ? fragment : undefined) } },
	};
	articleScopes.register("workspace", {
		title: { en: "the scope" },
		resolve: async () => ({ article: fragment, owner: tools }) as unknown as ResolvedArticle,
	});
	Reflect.set(getRenderData, "_app", {
		sitePresenterFactory: {
			fromContext: () => ({
				serializeArticleProps: async () => ({
					title: "Qqqq",
					ref: { path: fragment.ref.path.value },
					quiz: { mode: "survey" },
				}),
			}),
		},
		parserContextFactory: {
			fromArticle: async () => ({
				getCatalog: () => catalog,
				dependOnScope: () => {},
				dependOn: () => {},
				parsesFromScratch: () => false,
			}),
		},
		wm: { current: () => ({ getCatalog: async () => catalog }) },
	});

	return getRenderData.do({
		ctx: { user } as Args["ctx"],
		catalogName: "docs",
		fragmentId: owner === "tools" ? "qqqq" : "own",
		scope: owner === "tools" ? "workspace" : undefined,
	});
};

describe("elements/fragment/getRenderData", () => {
	test("includes article properties needed by the preview's question provider", async () => {
		expect(await renderFor(new User(), "docs")).toEqual(
			expect.objectContaining({
				articleProps: {
					title: "Qqqq",
					ref: { path: "tools/fragments/qqqq.md" },
					quiz: { mode: "survey" },
					questions: {},
				},
			}),
		);
	});

	test("serves a scope fragment to a user who can read the catalog that owns it", async () => {
		expect(await renderFor(new User(), "tools")).toEqual(
			expect.objectContaining({
				id: "qqqq",
				content: [{ type: "paragraph", content: [{ type: "text", text: "Qqqq text" }] }],
				owner: "tools",
				foreign: true,
			}),
		);
	});

	test("refuses a scope fragment to a user who cannot read the catalog that owns it", async () => {
		expect(await renderFor(docsReader(), "tools")).toBeNull();
	});

	test("says why a fragment is missing, as the article it sits in does", async () => {
		const articleScopes = new ArticleScopes();
		articleScopes.register("workspace", { title: { en: "the scope" }, resolve: async () => null });
		const catalog = { name: "docs", props: {}, articleScopes, customProviders: { fragmentProvider: {} } };
		Reflect.set(getRenderData, "_app", { wm: { current: () => ({ getCatalog: async () => catalog }) } });

		const answer = await getRenderData.do({
			ctx: { user: new User() } as Args["ctx"],
			catalogName: "docs",
			fragmentId: "nope",
			scope: "workspace",
		});

		expect(answer).toEqual({
			id: "nope",
			title: null,
			content: null,
			error: {
				reason: "not-found-in-scopes",
				id: "nope",
				scopes: [{ name: "workspace", title: { en: "the scope" } }],
			},
		});
	});

	test("serves the requested catalog's own fragment without asking about another catalog", async () => {
		expect(await renderFor(docsReader(), "docs")).toEqual(expect.objectContaining({ foreign: false }));
	});

	test("refuses even the requested catalog's own fragment to a user who cannot read that catalog", async () => {
		expect(await renderFor(new Stranger(), "docs")).toBeNull();
	});
});
