import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type CommandTree, createCommands } from "@app/commands";
import getApp from "@app/node/app";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import Permission from "@ext/security/logic/Permission/Permission";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";

const md = (title: string, body = "", extra = "") => `---\ntitle: ${title}\n${extra}---\n\n${body}\n`;

const ARTICLE = [
	"![](./pic.png)",
	"[The form](./form.pdf)",
	"[drawio:./scheme.svg]",
	"[mermaid:./flow.mermaid]",
	"[openapi:./spec.yaml]",
	"[Shared](../other/shared.pdf)",
].join("\n\n");

const FILES: Record<string, string> = {
	"docs/.doc-root.yaml": "title: Docs\n",
	"docs/article.md": md("Article", ARTICLE),
	"docs/pic.png": "picture",
	"docs/form.pdf": "form",
	"docs/scheme.svg": "<svg/>",
	"docs/flow.mermaid": "graph TD; A-->B",
	"docs/spec.yaml": "openapi: 3.0.0\ncomponents:\n  schemas:\n    Pet:\n      $ref: './common.yaml#/Pet'\n",
	"docs/common.yaml": "Pet:\n  type: object\n",
	"docs/internal.png": "a file no article shows",
	"docs/secret.yaml": "token: a secret no article shows\n",
	"docs/.private/key.txt": "a file the catalog keeps for itself",
	"docs/open/_index.md": md("Open", "", "private:\n  - readers\n"),
	"docs/open/page.md": md("Page", "![](./open.png)"),
	"docs/open/open.png": "open picture",
	"docs/closed/_index.md": md("Closed", "", "private:\n  - writers\n"),
	"docs/closed/secret.md": md("Secret", "![](./closed.png)"),
	"docs/closed/closed.png": "closed picture",
	"other/.doc-root.yaml": "title: Other\n",
	"other/other.md": md("Other", "![](./secret.png)"),
	"other/secret.png": "another catalog's picture",
	"other/shared.pdf": "a file of another catalog an article of docs shows",
	"sect/.doc-root.yaml": "title: Sections\nsyntax: xml\n",
	"sect/open/_index.md": md("Open", "", "private:\n  - readers\n"),
	"sect/open/page.md": md("Page", '<fragment id="local"/>'),
	"sect/closed/_index.md": md("Closed", "", "private:\n  - writers\n"),
	"sect/closed/page.md": md("Closed page", "Shows no fragment"),
	"sect/.gramax/fragments/local.md": md("Local", "![](./frag.png)"),
	"sect/.gramax/fragments/frag.png": "fragment picture",
};

class PortalUser extends User {
	override get type() {
		return "enterprise" as const;
	}
}

const userWith = (permissions: Record<string, Permission> = {}) => {
	const user = new PortalUser();
	for (const [catalog, permission] of Object.entries(permissions)) user.addCatalogPermission(catalog, permission);
	return new TestContext({ user });
};

/** Reads the whole catalog `docs`. */
const reader = () => userWith({ docs: readPermission });
/** Reads the section `open` of `docs` and of `sect` only. */
const sectionReader = () => userWith({ docs: new Permission(["readers"]), sect: new Permission(["readers"]) });
/** Reads nothing. */
const stranger = () => userWith();

let root: string;
let commands: CommandTree;
let app: Application;

const text = async (item: { getContentAsBinary: () => Promise<Buffer> } | undefined) => {
	const content = await item?.getContentAsBinary();
	return content?.length ? content.toString() : null;
};

const load = async (ctx: TestContext, articlePath: string, src: string, catalogName = "docs") => {
	const get = commands.article.resource.get;
	return text((await get.do(get.params(ctx, { catalogName, articlePath, src }, undefined)))?.hashItem);
};

const loadQuery = async (ctx: TestContext, query: Record<string, string>) => {
	const get = commands.article.resource.get;
	return text((await get.do(get.params(ctx, query, undefined)))?.hashItem);
};

const loadByUrl = (ctx: TestContext, url: string) =>
	loadQuery(ctx, Object.fromEntries(new URL(url, "http://portal.test").searchParams));

const parsed = async (catalogName: string, articlePath: string) => {
	const { parser, parserContextFactory, wm } = app;
	const catalog = await wm.current().getContextlessCatalog(catalogName);
	const article = catalog.findItemByItemPath<Article>(new Path(articlePath));
	return parseContent(article, catalog, new TestContext(), parser, parserContextFactory);
};

/** The address the server gives the page for an image `src`, at any depth of the render tree. */
const imageOf = (node: unknown, src: string): string | undefined => {
	if (!node || typeof node !== "object") return;
	const { name, attributes } = node as { name?: string; attributes?: { src: string; renderSrc?: string } };
	if (name === "Image" && attributes?.src === src) return attributes.renderSrc;
	for (const value of Object.values(node)) {
		const found = imageOf(value, src);
		if (found) return found;
	}
};

const loadByPath = async (ctx: TestContext, fullResourcePath: string) => {
	const getByPath = commands.article.resource.getByPath;
	return text(
		(await getByPath.do(getByPath.params(ctx, { catalogName: "docs", fullResourcePath }, undefined)))?.hashItem,
	);
};

const refFiles = async (ctx: TestContext, body?: { refs?: string[]; spec?: string }) => {
	const getAllRefFiles = commands.article.resource.openapi.getAllRefFiles;
	const query = { catalogName: "docs", articlePath: "docs/article.md", src: "./spec.yaml" };
	return Object.keys((await getAllRefFiles.do(getAllRefFiles.params(ctx, query, body))).files);
};

describe("Files of an article on a portal", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-article-scope-"));
		for (const [path, content] of Object.entries(FILES)) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		delete global.app;
		delete global.commands;
		delete global.config;
		delete process.env.GES_URL;
		process.env.ROOT_PATH = root;
		app = await getApp();
		commands = createCommands(app);
	});

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
	});

	describe("article/resource/get", () => {
		test.each([
			["./pic.png", "picture"],
			["pic.png", "picture"],
			["./form.pdf", "form"],
			["./scheme.svg", "<svg/>"],
			["./flow.mermaid", "graph TD; A-->B"],
			["./spec.yaml", FILES["docs/spec.yaml"]],
			["common.yaml", FILES["docs/common.yaml"]],
		])("serves a reader of the article %s, which it shows", async (src, content) => {
			expect(await load(reader(), "docs/article.md", src)).toBe(content);
		});

		test.each([
			["a file of its folder it does not show", "./internal.png"],
			["a file of a closed section", "./closed/closed.png"],
			["a file of another catalog", "../other/secret.png"],
			["a file the catalog keeps for itself", "./.private/key.txt"],
			["an absolute path", "/docs/internal.png"],
			["a path out of the workspace", "../../../../etc/passwd"],
		])("does not serve a reader of the article %s", async (_, src) => {
			expect(await load(reader(), "docs/article.md", src)).toBeNull();
		});

		test("serves a reader of a section the files its articles show, and nothing of another section", async () => {
			expect(await load(sectionReader(), "docs/open/page.md", "./open.png")).toBe("open picture");
			expect(await load(sectionReader(), "docs/open/page.md", "../closed/closed.png")).toBeNull();
			expect(await load(sectionReader(), "docs/closed/secret.md", "./closed.png")).toBeNull();
			expect(await load(sectionReader(), "docs/article.md", "./pic.png")).toBeNull();
		});

		test("serves a reader of the whole catalog the files of every section", async () => {
			expect(await load(reader(), "docs/closed/secret.md", "./closed.png")).toBe("closed picture");
		});

		test("serves a file of another catalog the article shows only to a reader of that catalog", async () => {
			expect(await load(reader(), "docs/article.md", "../other/shared.pdf")).toBeNull();
			const readsBoth = userWith({ docs: readPermission, other: readPermission });
			expect(await load(readsBoth, "docs/article.md", "../other/shared.pdf")).toBe(FILES["other/shared.pdf"]);
			expect(await load(readsBoth, "docs/article.md", "../other/secret.png")).toBeNull();
		});

		test("serves a reader of a section the catalog's own fragment a page of it shows, through that page", async () => {
			const page = await parsed("sect", "sect/open/page.md");
			const renderSrc = imageOf(page.renderTree, "./frag.png");
			expect(renderSrc).toBeTruthy();

			expect(await loadByUrl(sectionReader(), renderSrc)).toBe("fragment picture");
			expect(await loadByUrl(stranger(), renderSrc)).toBeNull();
			const throughClosed = renderSrc.replace("open%2Fpage.md", "closed%2Fpage.md");
			expect(throughClosed).not.toBe(renderSrc);
			expect(await loadByUrl(userWith({ sect: new Permission(["writers"]) }), throughClosed)).toBeNull();
			const fragment = { providerType: "fragment", articlePath: "local", src: "./frag.png" };
			expect(await loadQuery(sectionReader(), { catalogName: "sect", ...fragment })).toBeNull();
		});

		test("does not serve someone who reads nothing", async () => {
			expect(await load(stranger(), "docs/article.md", "./pic.png")).toBeNull();
			expect(await load(stranger(), "other/other.md", "./secret.png", "other")).toBeNull();
		});
	});

	describe("article/resource/openApi/getAllRefFiles", () => {
		test("hands a reader the files the spec refers to", async () => {
			expect(await refFiles(reader())).toEqual(["common.yaml"]);
			expect(await refFiles(reader(), { refs: ["./common.yaml"] })).toEqual(["./common.yaml"]);
		});

		test("does not hand a reader a file the article does not show, named or referred to by a spec it sends", async () => {
			const spec =
				"openapi: 3.0.0\npaths:\n  /a:\n    $ref: './secret.yaml'\n  /b:\n    $ref: '../other/secret.png'\n";

			expect(await refFiles(reader(), { spec })).toEqual([]);
			expect(
				await refFiles(reader(), { refs: ["./secret.yaml", "../other/secret.png", "./article.md"] }),
			).toEqual([]);
		});

		test("hands someone who cannot read the article nothing", async () => {
			expect(await refFiles(stranger())).toEqual([]);
			expect(await refFiles(sectionReader(), { refs: ["./common.yaml"] })).toEqual([]);
		});
	});

	describe("article/resource/getByPath", () => {
		test("serves a reader of the whole catalog a file inside it", async () => {
			expect(await loadByPath(reader(), "pic.png")).toBe("picture");
			expect(await loadByPath(reader(), "closed/closed.png")).toBe("closed picture");
		});

		test.each([
			["a file of another catalog", "../other/secret.png"],
			["a file the catalog keeps for itself", ".private/key.txt"],
			["a path out of the workspace", "../../../../etc/passwd"],
		])("does not serve a reader of the whole catalog %s", async (_, path) => {
			expect(await loadByPath(reader(), path)).toBeNull();
		});

		test("does not serve someone who does not read the whole catalog", async () => {
			expect(await loadByPath(sectionReader(), "open/open.png")).toBeNull();
			expect(await loadByPath(stranger(), "pic.png")).toBeNull();
		});
	});
});
