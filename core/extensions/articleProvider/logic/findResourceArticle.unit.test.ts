import { getExecutingEnvironment } from "@app/resolveModule/env";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import ResourceManager from "@core/Resource/ResourceManager";
import ArticleScopes, { type ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import { type RenderableTreeNode, Tag } from "@ext/markdown/core/render/logic/Markdoc";
import Permission from "@ext/security/logic/Permission/Permission";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import findResourceArticle, {
	holdsFragment,
	isShownBy,
	type ResourceRequest,
	resolvesInside,
	servesFile,
} from "./findResourceArticle";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "docportal"),
}));

/** The desktop or the web editor: the reader holds the whole clone. */
const inEditor = () => {
	beforeEach(() => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("tauri");
	});
	afterEach(() => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("docportal");
	});
};

class Stranger extends User {
	override get type() {
		return "enterprise" as const;
	}
}

/** An anonymous visitor or a guest of a portal: reads the catalog `docs`, is in no group that reads `tools`. */
const visitor = () => {
	const user = new Stranger();
	user.addCatalogPermission("docs", readPermission);
	return user;
};

/** In a group that reads some articles of `docs`, not the catalog itself. */
const memberOf = (group: string) => {
	const user = new Stranger();
	user.addCatalogPermission("docs", new Permission([group]));
	return user;
};

const shownFragment = (id: string, owner: string, content: RenderableTreeNode[] = []) =>
	new Tag("Fragment", { id, owner, content }, content);

const hostTree = (...children: RenderableTreeNode[]) => new Tag("article", {}, children);

const fragmentResources = (articlePath: Path) => {
	const resourceManager = new ResourceManager(null, articlePath.parentDirectoryPath);
	resourceManager.set(new Path("./pic.png"));
	resourceManager.set(new Path("../../../docs/secret.md"));
	return resourceManager;
};

const fakeArticle = (path: string, parsed: object, props: { hidden?: boolean; private?: string[] } = {}) => ({
	type: ItemType.article,
	props,
	ref: { path: new Path(path) },
	neededPermission: new Permission(props.private),
	getContent: async () => "",
	beginParse: () => () => {},
	isParseStale: () => false,
	parsedContent: {
		isNull: async () => !("renderTree" in parsed),
		write: async (writer: () => unknown) => writer(),
		read: async (reader: (content: object) => unknown) => reader(parsed),
	},
});

type Host = { tree: unknown; hidden?: boolean; private?: string[] };

/** An article whose parse refers to the files `fragmentResources` names, next to it, and to `more`. */
const showingArticle = (path: string, props: { private?: string[] } = {}, more: string[] = []) => {
	const resourceManager = fragmentResources(new Path(path));
	for (const src of more) resourceManager.set(new Path(src));
	return fakeArticle(path, { parsedContext: { getResourceManager: () => resourceManager } }, props);
};

const setup = (ownerBasePath = "tools", host?: Host) => {
	const fragment = showingArticle(`${ownerBasePath}/fragments/nested/qqqq.md`);
	const ownFragment = showingArticle("docs/.gramax/fragments/local.md");
	const ownArticle = showingArticle("docs/own.md", {}, [
		"./own.comments.yaml",
		"../other/shared.pdf",
		"./.git/config",
	]);
	const privateArticle = showingArticle("docs/private.md", { private: ["writers"] });
	const hostArticle = host && fakeArticle("docs/host.md", { renderTree: host.tree }, host);

	const articleScopes = new ArticleScopes();
	const owner = {
		name: "tools",
		basePath: new Path(ownerBasePath),
		props: {},
		perms: new Permission([]),
		articleScopes,
		customProviders: { fragmentProvider: { getArticle: (): undefined => undefined } },
	};
	articleScopes.register("workspace", {
		title: { en: "the scope" },
		resolve: async (_, id) => (id === "qqqq" ? ({ article: fragment, owner } as unknown as ResolvedArticle) : null),
	});

	const items: Record<string, unknown> = {
		"docs/own.md": ownArticle,
		"docs/private.md": privateArticle,
		"docs/host.md": hostArticle,
	};
	const docs = {
		name: "docs",
		basePath: new Path("docs"),
		props: {},
		perms: new Permission([]),
		articleScopes,
		customProviders: {
			fragmentProvider: { getArticle: (id: string) => (id === "local" ? ownFragment : undefined) },
		},
		findItemByItemPath: (path: Path) => items[path.value],
	};

	// As the parser does, a parse carries the context it was made in: here, with the files its article refers to.
	const fromArticle = jest.fn(async (article: ReturnType<typeof fakeArticle>) =>
		article.parsedContent.read((parsed: { parsedContext?: object }) => parsed.parsedContext),
	);
	// As `Workspace.getCatalog` answers: a contextual wrapper of its own, never the object a scope resolves to.
	const getCatalog = async (name: string) => (name === "tools" ? { ...owner } : name === "docs" ? docs : undefined);
	const other = { name: "other", perms: new Permission([]) };
	const getBaseCatalogByPath = (path: Path) => (path.startsWith(new Path("other/")) ? other : undefined);
	const app = {
		parser: {
			parse: async (_: string, parsedContext: object) => ({ editTree: {}, renderTree: {}, parsedContext }),
		},
		parserContextFactory: { fromArticle },
		wm: { current: () => ({ getCatalog, getBaseCatalogByPath }) },
	} as unknown as Parameters<typeof findResourceArticle>[0];

	const ask = async (user: User, request: Partial<ResourceRequest> & { catalogName?: string } = {}) => {
		const { catalogName = "docs", ...rest } = request;
		const catalog = (await getCatalog(catalogName)) as unknown as ContextualCatalog;
		return findResourceArticle(app, { user } as Context, catalog, {
			articlePath: new Path("qqqq"),
			providerType: "fragment",
			scope: catalogName === "docs" ? "workspace" : undefined,
			src: new Path("./pic.png"),
			...rest,
		});
	};

	return { ask, fromArticle, fragment, ownFragment, ownArticle, privateArticle, owner, docs };
};

const viaHost = { catalogName: "docs", articlePath: new Path("docs/host.md") };

describe("holdsFragment", () => {
	it("finds a fragment tag of that id and owner, at any depth of the render tree", () => {
		expect(holdsFragment(hostTree(shownFragment("qqqq", "tools")), "qqqq", "tools")).toBe(true);
		expect(holdsFragment(hostTree(new Tag("p", {}, [shownFragment("qqqq", "tools")])), "qqqq", "tools")).toBe(true);
	});

	it("finds a fragment nested in the content of another fragment", () => {
		const tree = hostTree(shownFragment("outer", "tools", [shownFragment("qqqq", "tools")]));

		expect(holdsFragment(tree, "qqqq", "tools")).toBe(true);
	});

	it("finds an editor node of that id and owner, nested in nodes or in another fragment's content", () => {
		const node = { type: "fragment", attrs: { id: "qqqq", owner: "tools" } };

		expect(holdsFragment({ type: "doc", content: [{ type: "paragraph", content: [node] }] }, "qqqq", "tools")).toBe(
			true,
		);
		expect(
			holdsFragment(
				{ type: "doc", content: [{ type: "fragment", attrs: { content: [node] } }] },
				"qqqq",
				"tools",
			),
		).toBe(true);
	});

	it("does not take a fragment of another id or another owner", () => {
		const tree = hostTree(shownFragment("other", "tools"), shownFragment("qqqq", "elsewhere"));

		expect(holdsFragment(tree, "qqqq", "tools")).toBe(false);
	});

	it("does not take text or an empty tree", () => {
		expect(holdsFragment("qqqq", "qqqq", "tools")).toBe(false);
		expect(holdsFragment(null, "qqqq", "tools")).toBe(false);
		expect(holdsFragment(hostTree(), "qqqq", "tools")).toBe(false);
	});
});

describe.each([
	["a working-tree catalog", "tools"],
	["a catalog read from a git reference", "tools:refs%2Fremotes%2Forigin%2Fmaster"],
])("resolvesInside for %s", (_, basePath) => {
	const owner = { basePath: new Path(basePath) } as ReadonlyCatalog;
	const resourceManager = fragmentResources(new Path(`${basePath}/fragments/nested/qqqq.md`));

	it.each(["./pic.png", "../../images/pic.png"])("keeps %s, which stays inside the owner", (src) => {
		expect(resolvesInside(owner, resourceManager, new Path(src))).toBe(true);
	});

	it.each(["../../../docs/secret.md", ".../../secret.md"])("refuses %s, which leaves the owner", (src) => {
		expect(resolvesInside(owner, resourceManager, new Path(src))).toBe(false);
	});
});

describe("isShownBy", () => {
	const resourceManager = fragmentResources(new Path("tools/fragments/nested/qqqq.md"));

	it.each(["./pic.png", "pic.png"])("takes %s, a file the parse refers to", (src) => {
		expect(isShownBy(resourceManager, new Path(src))).toBe(true);
	});

	it("refuses a file of the same folder the parse does not refer to", () => {
		expect(isShownBy(resourceManager, new Path("./internal.png"))).toBe(false);
	});
});

describe("servesFile", () => {
	const owner = { basePath: new Path("docs") } as ReadonlyCatalog;
	const resourceManager = fragmentResources(new Path("docs/guide/article.md"));

	it("hands out on a portal a file the article shows, inside its catalog", () => {
		expect(servesFile(owner, resourceManager, new Path("pic.png"))).toBe(true);
		expect(servesFile(owner, resourceManager, new Path("./internal.png"))).toBe(false);
		expect(servesFile(owner, resourceManager, new Path("../../../docs/secret.md"))).toBe(false);
	});

	describe("in an editor", () => {
		inEditor();

		it("hands out any file", () => {
			expect(servesFile(owner, resourceManager, new Path("../../../docs/secret.md"))).toBe(true);
		});
	});
});

describe("findResourceArticle", () => {
	describe("an article of the asking catalog, in an editor", () => {
		inEditor();

		it("is served to anyone, with any file", async () => {
			const { ask, ownArticle, docs, fromArticle } = setup();
			const request = { providerType: undefined, articlePath: new Path("docs/own.md") } as const;

			expect(await ask(new Stranger(), { ...request, src: new Path("../elsewhere/x.png") })).toMatchObject({
				article: ownArticle,
				owner: docs,
			});
			expect(await ask(new Stranger(), { ...request, src: new Path("../../tools/x.png") })).toMatchObject({
				article: ownArticle,
				owner: docs,
			});
			expect(fromArticle).toHaveBeenCalledWith(ownArticle, docs, expect.anything());
		});
	});

	describe("an article of the asking catalog, on a portal", () => {
		const own = { providerType: undefined, articlePath: new Path("docs/own.md") } as const;
		const closed = { providerType: undefined, articlePath: new Path("docs/private.md") } as const;

		it("is served to a reader of the article with a file it shows", async () => {
			const { ask, ownArticle, docs } = setup();

			expect(await ask(visitor(), own)).toMatchObject({
				article: ownArticle,
				owner: docs,
				absolutePath: new Path("docs/pic.png"),
				insideOwner: true,
				readableCatalog: null,
			});
			expect(await ask(visitor(), { ...own, src: new Path("pic.png") })).toMatchObject({
				article: ownArticle,
				owner: docs,
			});
		});

		it.each(["./internal.png", "../elsewhere/x.png", "/etc/passwd", "../../../etc/passwd", "./"])(
			"is refused %s, a file the article does not show",
			async (src) => {
				const { ask } = setup();

				expect(await ask(visitor(), { ...own, src: new Path(src) })).toMatchObject({
					refused: expect.stringMatching(/^resource-(not-shown|outside-owner)$/),
				});
			},
		);

		it("is refused a file the article shows that leaves its catalog", async () => {
			const { ask } = setup();

			expect(await ask(visitor(), { ...own, src: new Path("../../../docs/secret.md") })).toEqual({
				refused: "resource-outside-owner",
				attrs: { src: "../../../docs/secret.md", owner: "docs" },
			});
		});

		it("is refused, before it is parsed, to someone who cannot read the article", async () => {
			const { ask, fromArticle } = setup();

			expect(await ask(new Stranger(), own)).toEqual({
				refused: "article-not-readable",
				attrs: { articlePath: "docs/own.md" },
			});
			expect(await ask(memberOf("readers"), closed)).toMatchObject({ refused: "article-not-readable" });
			expect(fromArticle).not.toHaveBeenCalled();
		});

		it("is served, closed to the catalog, to the group the article lets in", async () => {
			const { ask, privateArticle, docs } = setup();

			expect(await ask(memberOf("writers"), closed)).toMatchObject({ article: privateArticle, owner: docs });
		});

		it("is served a file of another catalog it shows only to a reader of that catalog", async () => {
			const { ask, ownArticle, docs } = setup();
			const request = { ...own, src: new Path("../other/shared.pdf") };

			expect(await ask(visitor(), request)).toMatchObject({ refused: "resource-outside-owner" });
			const readsOther = visitor();
			readsOther.addCatalogPermission("other", readPermission);
			expect(await ask(readsOther, request)).toMatchObject({
				article: ownArticle,
				owner: docs,
				absolutePath: new Path("other/shared.pdf"),
				insideOwner: false,
				readableCatalog: { name: "other" },
			});
		});

		it("is refused the comments of the article, which its parse refers to", async () => {
			const { ask } = setup();

			expect(await ask(visitor(), { ...own, src: new Path("./own.comments.yaml") })).toMatchObject({
				refused: "resource-not-shown",
			});
		});

		it("is refused the repository's own data, though the article refers to it", async () => {
			const { ask } = setup();

			expect(await ask(visitor(), { ...own, src: new Path("./.git/config") })).toMatchObject({
				refused: "resource-not-shown",
			});
		});

		describe("the catalog's own fragment, without asking a scope", () => {
			const local = { articlePath: new Path("local"), scope: undefined as string };
			const shows = hostTree(shownFragment("local", "docs"));

			it("is served to a reader of the catalog with the files it shows only", async () => {
				const { ask, ownFragment, docs } = setup();

				expect(await ask(visitor(), local)).toMatchObject({ article: ownFragment, owner: docs });
				expect(await ask(visitor(), { ...local, src: new Path("./internal.png") })).toMatchObject({
					refused: "resource-not-shown",
				});
			});

			it("is served to a reader of a section through a page of it that shows the fragment", async () => {
				const { ask, ownFragment, docs } = setup("tools", { tree: shows, private: ["writers"] });

				expect(await ask(memberOf("writers"), { ...local, host: viaHost })).toMatchObject({
					article: ownFragment,
					owner: docs,
				});
			});

			it("is refused to someone who reads no page that shows it", async () => {
				const { ask } = setup("tools", { tree: hostTree(), private: ["writers"] });

				expect(await ask(new Stranger(), local)).toMatchObject({ refused: "owner-not-readable" });
				expect(await ask(memberOf("writers"), { ...local, host: viaHost })).toMatchObject({
					refused: "owner-not-readable",
				});
			});
		});

		it("is refused when there is no such article, nor a fragment of that id in the scope", async () => {
			const { ask } = setup();

			expect(await ask(new User(), { providerType: undefined, articlePath: new Path("docs/none.md") })).toEqual({
				refused: "no-article",
				attrs: { articlePath: "docs/none.md" },
			});
			expect(await ask(new User(), { articlePath: new Path("none") })).toMatchObject({ refused: "no-article" });
		});
	});

	describe("a scope fragment, for a user who reads the catalog that owns it", () => {
		describe("in an editor", () => {
			inEditor();

			it("is parsed in the owner and served with any file inside it", async () => {
				const { ask, fragment, owner, fromArticle } = setup();

				expect(await ask(new User())).toMatchObject({ article: fragment, owner });
				expect(await ask(new User(), { src: new Path("../../images/pic.png") })).toMatchObject({
					article: fragment,
					owner,
				});
				expect(fromArticle).toHaveBeenCalledWith(fragment, owner, expect.anything());
			});
		});

		it("is served on a portal with the files it shows only", async () => {
			const { ask, fragment, owner } = setup();

			expect(await ask(new User())).toMatchObject({ article: fragment, owner });
			expect(await ask(new User(), { src: new Path("../../images/pic.png") })).toMatchObject({
				refused: "resource-not-shown",
			});
		});

		it.each(["tools", "tools:refs%2Fremotes%2Forigin%2Fmaster"])(
			"is refused a file that leaves the owner at %s",
			async (basePath) => {
				const { ask } = setup(basePath);

				expect(await ask(new User(), { src: new Path("../../../docs/secret.md") })).toEqual({
					refused: "resource-outside-owner",
					attrs: { src: "../../../docs/secret.md", owner: "tools" },
				});
			},
		);
	});

	describe("a scope fragment, for a visitor who does not read the owner", () => {
		const shows = hostTree(shownFragment("qqqq", "tools"));

		it("is refused without a host, before it is parsed", async () => {
			const { ask, fromArticle } = setup();

			expect(await ask(visitor())).toEqual({ refused: "owner-not-readable", attrs: { owner: "tools" } });
			expect(fromArticle).not.toHaveBeenCalled();
		});

		it("is served through a host the visitor reads that shows the fragment", async () => {
			const { ask, fragment, owner } = setup("tools", { tree: shows });

			expect(await ask(visitor(), { host: viaHost })).toMatchObject({ article: fragment, owner });
		});

		it("is served through a host the visitor reads by its own group, as the page itself is", async () => {
			const { ask, fragment, owner } = setup("tools", { tree: shows, private: ["writers"] });

			expect(await ask(memberOf("writers"), { host: viaHost })).toMatchObject({ article: fragment, owner });
		});

		it.each([
			["the visitor may not read the host", setup("tools", { tree: shows }), new Stranger(), viaHost],
			[
				"the host is closed to the visitor's group",
				setup("tools", { tree: shows, private: ["writers"] }),
				memberOf("readers"),
				viaHost,
			],
			["the host is hidden", setup("tools", { tree: shows, hidden: true }), visitor(), viaHost],
			["the host article does not exist", setup(), visitor(), viaHost],
			[
				"the host catalog does not exist",
				setup("tools", { tree: shows }),
				visitor(),
				{ ...viaHost, catalogName: "x" },
			],
			[
				"the host shows another fragment",
				setup("tools", { tree: hostTree(shownFragment("other", "tools")) }),
				visitor(),
				viaHost,
			],
			[
				"the host shows a fragment of that id from another owner",
				setup("tools", { tree: hostTree(shownFragment("qqqq", "elsewhere")) }),
				visitor(),
				viaHost,
			],
		])("is refused when %s", async (_, { ask }, user, host) => {
			expect(await ask(user, { host })).toEqual({ refused: "owner-not-readable", attrs: { owner: "tools" } });
		});

		it("is refused through the host a file of the owner the fragment does not refer to", async () => {
			const { ask } = setup("tools", { tree: shows });

			expect(await ask(visitor(), { host: viaHost, src: new Path("../../images/pic.png") })).toEqual({
				refused: "resource-not-shown",
				attrs: { src: "../../images/pic.png", owner: "tools" },
			});
		});

		it("is refused through the host a file that leaves the owner, though the fragment refers to it", async () => {
			const { ask } = setup("tools", { tree: shows });

			expect(await ask(visitor(), { host: viaHost, src: new Path("../../../docs/secret.md") })).toMatchObject({
				refused: "resource-outside-owner",
			});
		});

		describe("asked by the owner's own catalog name, as a fragment nested in another one asks", () => {
			const nested = hostTree(shownFragment("outer", "tools", [shownFragment("qqqq", "tools")]));

			it("is refused without a host: naming the owner is no right to read it", async () => {
				const { ask } = setup();

				expect(await ask(visitor(), { catalogName: "tools" })).toMatchObject({ refused: "owner-not-readable" });
			});

			it("is served through a host that shows it, and only with the files it refers to", async () => {
				const { ask, fragment, owner } = setup("tools", { tree: nested });

				expect(await ask(visitor(), { catalogName: "tools", host: viaHost })).toMatchObject({
					article: fragment,
					owner,
				});
				expect(
					await ask(visitor(), {
						catalogName: "tools",
						host: viaHost,
						src: new Path("../../images/pic.png"),
					}),
				).toMatchObject({ refused: "resource-not-shown" });
			});
		});
	});
});
