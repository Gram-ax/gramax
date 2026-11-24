/**
 * @jest-environment node
 */

import { type CommandTree, findCommand } from "@app/commands";
import { getExecutingEnvironment, isServerMode } from "@app/resolveModule/env";
import {
	articleMd,
	callAsPortal,
	createSandbox,
	docRoot,
	PortalContext,
	PortalUser,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import type Query from "@core/Api/Query";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import User from "@ext/security/logic/User/User";

jest.mock("@app/resolveModule/env", () => {
	const actual = jest.requireActual("@app/resolveModule/env");
	return {
		...actual,
		getExecutingEnvironment: jest.fn(actual.getExecutingEnvironment),
		isServerMode: jest.fn(actual.isServerMode),
	};
});

describe("catalog reads on DocPortal", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;
	// Reads catalog A only; catalog B is closed to them.
	let reader: PortalUser;

	beforeAll(async () => {
		sandbox = createSandbox(
			{
				"A/.doc-root.yaml": docRoot("A"),
				"A/article.md": articleMd(
					"A article",
					"## A heading\n\ntext\n\n![](./image.png)\n\n[openapi:./api.yaml]",
				),
				"A/image.png": "A image",
				"A/unshown.png": "A image no article shows",
				"A/section/deep.md": articleMd("A deep", "![](../image.png)"),
				"A/.gramax/fragments/a-fragment.md": articleMd(
					"A fragment",
					"A fragment body\n\n![](./a-fragment.png)",
				),
				"A/.gramax/fragments/a-fragment.png": "A fragment image",
				"B/.doc-root.yaml": docRoot("B"),
				"B/secret.md": articleMd("B secret", "## B secret heading\n\ntext"),
				"B/secret.png": "B secret image",
				"B/.gramax/fragments/b-fragment.md": articleMd("B fragment", "B fragment body"),
				"B/secret.yaml": "secret: B",
				"A/api.yaml": "openapi: 3.0.0\na:\n  $ref: ./local.yaml\n",
				"A/local.yaml": "local: A",
				"S/.doc-root.yaml": docRoot("S", "private:\n  - staff"),
				"S/page.md": articleMd("S page"),
				"P/.doc-root.yaml": docRoot("P"),
				"P/open/_index.md": "---\ntitle: Open\nprivate:\n  - readers\n---\n",
				"P/open/page.md": articleMd("P page", "![](./open.png)\n\n[openapi:./api.yaml]"),
				"P/open/open.png": "open picture",
				"P/open/api.yaml": "openapi: 3.0.0\na:\n  $ref: ./local.yaml\n",
				"P/open/local.yaml": "local: P",
				"P/closed/_index.md": "---\ntitle: Closed\nprivate:\n  - writers\n---\n",
				"P/closed/secret.md": articleMd("P secret", "![](./closed.png)"),
				"P/closed/closed.png": "closed picture",
			},
			{ "outside.txt": "outside the workspace" },
		);
		process.env.SHARE_ACCESS_TOKEN = "test-share-access-token";
		({ app, commands } = await startServerApp(sandbox.root));
		reader = new PortalUser({ catalogs: { A: ["ReadCatalogContent"] } });
	});

	afterAll(() => {
		delete process.env.SHARE_ACCESS_TOKEN;
		resetServerApp();
		sandbox.dispose();
	});

	describe("article/resource/get", () => {
		const read = async (query: Query) => {
			const { result } = await callAsPortal(app, commands, commands.article.resource.get, reader, query);
			if (!result?.hashItem) return null;
			return (await result.hashItem.getContentAsBinary())?.toString() ?? null;
		};

		test("serves a resource of a readable catalog", async () => {
			expect(await read({ catalogName: "A", articlePath: "A/article.md", src: "./image.png" })).toBe("A image");
		});

		test("serves a resource that an article in a subfolder reaches with ..", async () => {
			expect(await read({ catalogName: "A", articlePath: "A/section/deep.md", src: "../image.png" })).toBe(
				"A image",
			);
		});

		test("serves a resource of a fragment", async () => {
			expect(
				await read({
					catalogName: "A",
					articlePath: "a-fragment",
					providerType: "fragment",
					src: "./a-fragment.png",
				}),
			).toBe("A fragment image");
		});

		test("does not serve a resource of a catalog the reader cannot read", async () => {
			expect(await read({ catalogName: "B", articlePath: "B/secret.md", src: "./secret.png" })).toBeNull();
		});

		test("does not let src climb into a neighbouring catalog", async () => {
			expect(await read({ catalogName: "A", articlePath: "A/article.md", src: "../B/secret.png" })).toBeNull();
		});

		test("does not let src climb out of the workspace", async () => {
			expect(
				await read({ catalogName: "A", articlePath: "A/section/deep.md", src: "../../../outside.txt" }),
			).toBeNull();
		});

		test("does not serve a file of a readable catalog that the article does not show", async () => {
			expect(await read({ catalogName: "A", articlePath: "A/article.md", src: "./unshown.png" })).toBeNull();
		});
	});

	// The catalog read gate lets through whom `findResourceArticle` serves: rights on an article are enough for its files.
	describe("files of an article, asked for by a reader of its section only", () => {
		const sectionReader = new PortalUser({ catalogs: { P: ["readers"] } });

		const ask = async (query: Query) => {
			const response = await callAsPortal(app, commands, commands.article.resource.get, sectionReader, query);
			const content = response.result?.hashItem
				? (await response.result.hashItem.getContentAsBinary()).toString()
				: null;
			return { status: response.status, content };
		};

		test("are served for an article of that section", async () => {
			expect(await ask({ catalogName: "P", articlePath: "P/open/page.md", src: "./open.png" })).toEqual({
				status: 200,
				content: "open picture",
			});
		});

		test("are refused for an article of another section, and for a file the article does not show", async () => {
			expect(
				(await ask({ catalogName: "P", articlePath: "P/closed/secret.md", src: "./closed.png" })).status,
			).toBe(403);
			expect(
				(await ask({ catalogName: "P", articlePath: "P/open/page.md", src: "../closed/closed.png" })).status,
			).toBe(403);
		});

		test("are refused when the request names another catalog besides the article's", async () => {
			const query = { catalogName: "P", articlePath: "P/open/page.md", src: "./open.png", targetCatalog: "B" };

			expect((await ask(query)).status).toBe(403);
		});

		test("include the files its OpenAPI spec refers to", async () => {
			const { status, result } = await callAsPortal(
				app,
				commands,
				commands.article.resource.openapi.getAllRefFiles,
				sectionReader,
				{ catalogName: "P", articlePath: "P/open/page.md", src: "./api.yaml" },
			);

			expect(status).toBe(200);
			expect(result.files).toEqual({ "local.yaml": { local: "P" } });
		});

		test("do not include a whole-catalog read by path", async () => {
			const response = await callAsPortal(app, commands, commands.article.resource.getByPath, sectionReader, {
				catalogName: "P",
				fullResourcePath: "open/open.png",
			});

			expect(response.status).toBe(403);
		});
	});

	describe("article/resource/getByPath", () => {
		const read = async (query: Query) => {
			const { result } = await callAsPortal(app, commands, commands.article.resource.getByPath, reader, query);
			if (!result?.hashItem) return null;
			return (await result.hashItem.getContentAsBinary())?.toString() || null;
		};

		test("serves a resource of a readable catalog", async () => {
			expect(await read({ catalogName: "A", fullResourcePath: "image.png" })).toBe("A image");
		});

		test("does not serve a resource of a catalog the reader cannot read", async () => {
			expect(await read({ catalogName: "B", fullResourcePath: "secret.png" })).toBeNull();
		});

		test("does not let the path climb into a neighbouring catalog", async () => {
			expect(await read({ catalogName: "A", fullResourcePath: "../B/secret.png" })).toBeNull();
		});
	});

	describe("elements/fragment/getRenderData", () => {
		const render = async (catalogName: string, fragmentId: string) =>
			(
				await callAsPortal(app, commands, commands.elements.fragment.getRenderData, reader, {
					catalogName,
					fragmentId,
				})
			).result;

		test("renders a fragment of a readable catalog", async () => {
			expect(await render("A", "a-fragment")).toMatchObject({ id: "a-fragment", title: "A fragment" });
		});

		test("does not render a fragment of a catalog the reader cannot read", async () => {
			expect(await render("B", "b-fragment")).toBeFalsy();
		});
	});

	describe("article/features/getRenderContentByLogicPath", () => {
		const render = async (catalogName: string, logicPath: string) =>
			(
				await callAsPortal(app, commands, commands.article.features.getRenderContentByLogicPath, reader, {
					catalogName,
					logicPath,
				})
			).result;

		test("renders an article of a readable catalog", async () => {
			expect(await render("A", "A/article")).toMatchObject({ title: "A article" });
		});

		test("does not render an article of a catalog the reader cannot read", async () => {
			expect(await render("B", "B/secret")).toBeFalsy();
		});
	});

	describe("article/resource/openApi/getAllRefFiles", () => {
		const refFiles = async (catalogName: string, articlePath: string, body: object) =>
			(
				await callAsPortal(
					app,
					commands,
					commands.article.resource.openapi.getAllRefFiles,
					reader,
					{ catalogName, articlePath, src: "./api.yaml" },
					body,
				)
			).result?.files;

		const spec = "a:\n  $ref: ./local.yaml\nb:\n  $ref: ../B/secret.yaml\n";

		test("resolves the references of a spec inside its catalog only", async () => {
			const files = await refFiles("A", "A/article.md", { spec });

			expect(Object.values(files)).toEqual([{ local: "A" }]);
		});

		test("does not read the references the request lists outside the catalog", async () => {
			const files = await refFiles("A", "A/article.md", { refs: ["./local.yaml", "../B/secret.yaml"] });

			expect(Object.values(files)).toEqual([{ local: "A" }]);
		});

		test("does not read a catalog the reader cannot read", async () => {
			expect((await refFiles("B", "B/secret.md", { refs: ["./secret.yaml"] })) ?? {}).toEqual({});
		});
	});

	describe("dbDiagram", () => {
		test("does not draw from a catalog the reader cannot read", async () => {
			const { result } = await callAsPortal(app, commands, commands.elements.diagram.getDbDiagram, reader, {
				catalogName: "B",
				articlePath: "B/secret.md",
				path: "./secret.yaml",
			});

			expect(result).toBeUndefined();
		});

		test("does not draw from a file outside the catalog", async () => {
			const { result } = await callAsPortal(app, commands, commands.elements.diagram.getDbDiagram, reader, {
				catalogName: "A",
				articlePath: "A/article.md",
				path: "../B/secret.yaml",
			});

			expect(result).toBeUndefined();
		});
	});

	describe("article/features/getArticleHeadersByRelativePath", () => {
		const headers = async (catalogName: string, articlePath: string, articleRelativePath: string) =>
			(
				await callAsPortal(app, commands, commands.article.features.getArticleHeadersByRelativePath, reader, {
					catalogName,
					articlePath,
					articleRelativePath,
				})
			).result;

		test("lists the headers of an article in a readable catalog", async () => {
			expect(await headers("A", "A/section/deep.md", "../article.md")).toEqual([
				expect.objectContaining({ title: "A heading" }),
			]);
		});

		test("does not list the headers of an article linked from another catalog", async () => {
			expect(await headers("A", "A/article.md", "../B/secret.md")).toEqual([]);
		});

		test("does not list the headers of an article in a catalog the reader cannot read", async () => {
			expect((await headers("B", "B/secret.md", "./secret.md")) ?? []).toEqual([]);
		});
	});

	describe("article/getProps", () => {
		test("serves the props of an article in a readable catalog", async () => {
			const { result } = await callAsPortal(app, commands, commands.article.getProps, reader, {
				catalogName: "A",
				path: "A/article.md",
			});

			expect(result).toMatchObject({ title: "A article" });
		});

		test("serves nothing from a catalog the reader cannot read", async () => {
			const { result } = await callAsPortal(app, commands, commands.article.getProps, reader, {
				catalogName: "B",
				path: "B/secret.md",
			});

			expect(result).toBeUndefined();
		});

		test("asks an anonymous visitor to sign in", async () => {
			const response = await callAsPortal(app, commands, commands.article.getProps, new User(), {
				catalogName: "A",
				path: "A/article.md",
			});

			expect(response.result).toBeUndefined();
			expect(response.status).toBe(401);
		});
	});

	describe("catalog/getProps", () => {
		// The Next server has no `window`; the jest setup adds one without `sessionStorage`, which `LastVisited` reads.
		const serverGlobal = global as { window?: unknown };
		let testWindow: unknown;
		beforeAll(() => {
			testWindow = serverGlobal.window;
			delete serverGlobal.window;
		});
		afterAll(() => {
			serverGlobal.window = testWindow;
		});

		test("serves the props of a readable catalog", async () => {
			const { result } = await callAsPortal(app, commands, commands.catalog.getProps, reader, {
				catalogName: "A",
			});

			expect(result).toMatchObject({ name: "A" });
		});

		test("serves nothing for a catalog the reader cannot read", async () => {
			const { result } = await callAsPortal(app, commands, commands.catalog.getProps, reader, {
				catalogName: "B",
			});

			expect(result).toBeUndefined();
		});
	});

	describe("resource paths", () => {
		test.each([
			[
				"article/resource/getPath",
				{ catalogName: "A", articlePath: "A/article.md", path: "./image.png" },
				"A/image.png",
			],
			["article/resource/getPathByCatalogPath", { catalogName: "A", path: "image.png" }, "A/image.png"],
		])("%s answers for a readable catalog", async (path, query, expected) => {
			const { result } = await callAsPortal(app, commands, findCommand(commands, path), reader, query);

			expect(result).toBe(expected);
		});

		test.each([
			["article/resource/getPath", { catalogName: "B", articlePath: "B/secret.md", path: "./secret.png" }],
			["article/resource/getPathByCatalogPath", { catalogName: "B", path: "secret.png" }],
		])("%s answers nothing for a catalog the reader cannot read", async (path, query) => {
			const { result } = await callAsPortal(app, commands, findCommand(commands, path), reader, query);

			expect(result).toBeUndefined();
		});

		test.each([
			["article/resource/getPath", { catalogName: "A", articlePath: "A/article.md", path: "./image.png" }],
			["article/resource/getPathByCatalogPath", { catalogName: "A", path: "image.png" }],
		])("%s asks an anonymous visitor to sign in", async (path, query) => {
			const response = await callAsPortal(app, commands, findCommand(commands, path), new User(), query);

			expect(response.status).toBe(401);
		});
	});

	describe("catalog/views/apply", () => {
		const parse = async (catalogName: string, articlePath: string) => {
			const catalog = await app.wm.current().getCatalog(catalogName, new TestContext());
			const article = catalog.findItemByItemPath<Article>(new Path(articlePath));
			await parseContent(article, catalog, new TestContext(), app.parser, app.parserContextFactory);
			return article;
		};

		test("applies a view to a readable catalog", async () => {
			const article = await parse("A", "A/article.md");

			const response = await callAsPortal(app, commands, commands.catalog.views.applyView, reader, {
				catalogName: "A",
				viewId: "any",
			});

			expect(response.status).toBe(200);
			expect(await article.parsedContent.isNull()).toBe(true);
		});

		test("does not reparse a catalog the reader cannot read", async () => {
			const article = await parse("B", "B/secret.md");

			await callAsPortal(app, commands, commands.catalog.views.applyView, new PortalUser({ signedIn: false }), {
				catalogName: "B",
				viewId: "any",
			});
			await callAsPortal(app, commands, commands.catalog.views.applyView, reader, {
				catalogName: "B",
				viewId: "any",
			});

			expect(await article.parsedContent.isNull()).toBe(false);
		});
	});

	describe("catalog/share/getShareTicket", () => {
		const shareLink = async (user: User, group: string) =>
			(
				await callAsPortal(app, commands, findCommand(commands, "catalog/share/getShareTicket"), user, {
					catalogName: "S",
					path: "S/page.md",
					group,
					date: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
				})
			).result;

		test("an editor of the catalog gets a link for one of its groups", async () => {
			const editor = new PortalUser({ catalogs: { S: ["ReadCatalogContent", "EditCatalog"] } });

			expect(await shareLink(editor, "staff")).toContain("?t=");
		});

		test("an editor cannot put another permission in the link", async () => {
			const editor = new PortalUser({ catalogs: { S: ["ReadCatalogContent", "EditCatalog"] } });

			expect(await shareLink(editor, "ReadCatalogContent")).toBeUndefined();
		});

		test("a reader of the catalog gets no link", async () => {
			expect(
				await shareLink(new PortalUser({ catalogs: { S: ["ReadCatalogContent"] } }), "staff"),
			).toBeUndefined();
		});

		test("a user who cannot read the catalog gets no link", async () => {
			expect(await shareLink(reader, "staff")).toBeUndefined();
		});
	});

	// The public API routes of apps/next and apps/docportal, and commands calling each other, run `do` without the
	// middleware chain, so each command still has to refuse by itself.
	describe("commands called directly", () => {
		const direct = async (path: string, query: Record<string, string>, body?: unknown) => {
			const command = findCommand(commands, path);
			return command.do(command.params(new PortalContext({ user: reader }), query, body));
		};

		test.each([
			["article/resource/get", { catalogName: "B", articlePath: "B/secret.md", src: "./secret.png" }],
			["article/resource/get", { catalogName: "A", articlePath: "A/article.md", src: "../B/secret.png" }],
			["article/resource/getByPath", { catalogName: "B", fullResourcePath: "secret.png" }],
			["article/resource/getByPath", { catalogName: "A", fullResourcePath: "../B/secret.png" }],
			["dbDiagram", { catalogName: "B", articlePath: "B/secret.md", path: "./secret.yaml" }],
			["dbDiagram", { catalogName: "A", articlePath: "A/article.md", path: "../B/secret.yaml" }],
			[
				"versionControl/diff/getDiffItemContent",
				{ catalogName: "A", scope: '"workdir"', filePath: "../B/secret.md" },
			],
			["article/getProps", { catalogName: "B", path: "B/secret.md" }],
			["catalog/getProps", { catalogName: "B" }],
			["article/resource/getPath", { catalogName: "B", articlePath: "B/secret.md", path: "./secret.png" }],
			["article/resource/getPathByCatalogPath", { catalogName: "B", path: "secret.png" }],
		])("%s refuses %j", async (path, query) => {
			expect(await direct(path, query)).toBeUndefined();
		});

		test.each([
			["elements/fragment/getRenderData", { catalogName: "B", fragmentId: "b-fragment" }],
			["article/features/getRenderContentByLogicPath", { catalogName: "B", logicPath: "B/secret" }],
		])("%s renders nothing for %j", async (path, query) => {
			expect(await direct(path, query)).toBeNull();
		});

		test("article/features/getArticleHeadersByRelativePath lists nothing from a closed catalog", async () => {
			const query = { catalogName: "B", articlePath: "B/secret.md", articleRelativePath: "./secret.md" };

			expect(await direct("article/features/getArticleHeadersByRelativePath", query)).toEqual([]);
		});

		test.each([
			[{ catalogName: "B", articlePath: "B/secret.md", src: "./api.yaml" }, { refs: ["./secret.yaml"] }],
			[{ catalogName: "A", articlePath: "A/article.md", src: "./api.yaml" }, { refs: ["../B/secret.yaml"] }],
		])("article/resource/openApi/getAllRefFiles reads nothing for %j", async (query, body) => {
			expect(await direct("article/resource/openApi/getAllRefFiles", query, body)).toEqual({ files: {} });
		});
	});

	describe("on desktop and web", () => {
		const serverMode = jest.mocked(isServerMode);
		const environment = jest.mocked(getExecutingEnvironment);
		const localUser = new User();

		beforeEach(() => {
			serverMode.mockReturnValue(false);
			environment.mockReturnValue("tauri");
		});
		afterEach(() => {
			const actual = jest.requireActual("@app/resolveModule/env");
			serverMode.mockImplementation(actual.isServerMode);
			environment.mockImplementation(actual.getExecutingEnvironment);
		});

		test("src reaches a neighbouring catalog as it did before", async () => {
			const { result } = await callAsPortal(app, commands, commands.article.resource.get, localUser, {
				catalogName: "A",
				articlePath: "A/article.md",
				src: "../B/secret.png",
			});

			expect((await result.hashItem.getContentAsBinary()).toString()).toBe("B secret image");
		});

		test("a path by catalog reaches a neighbouring catalog as it did before", async () => {
			const { result } = await callAsPortal(app, commands, commands.article.resource.getByPath, localUser, {
				catalogName: "A",
				fullResourcePath: "../B/secret.png",
			});

			expect((await result.hashItem.getContentAsBinary()).toString()).toBe("B secret image");
		});

		test("OpenAPI references reach a neighbouring catalog as they did before", async () => {
			const { result } = await callAsPortal(
				app,
				commands,
				commands.article.resource.openapi.getAllRefFiles,
				localUser,
				{ catalogName: "A", articlePath: "A/article.md", src: "./api.yaml" },
				{ refs: ["../B/secret.yaml"] },
			);

			expect(result.files).toEqual({ "../B/secret.yaml": { secret: "B" } });
		});

		test("a diagram reaches a neighbouring catalog as it did before", async () => {
			const { result } = await callAsPortal(app, commands, commands.elements.diagram.getDbDiagram, localUser, {
				catalogName: "A",
				articlePath: "A/article.md",
				path: "../B/secret.yaml",
			});

			expect(result?.hashItem).toBeDefined();
		});
	});
});
