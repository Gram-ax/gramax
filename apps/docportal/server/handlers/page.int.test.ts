/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import { articleMd, createSandbox, docRoot, resetServerApp, startServerApp } from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import type { ArticlePageProps } from "@components/Pages/models/Pages";
import DocportalApiRequest from "../logic/DocportalApiRequest";
import DocportalApiResponse from "../logic/DocportalApiResponse";
import ServerContext from "../types/ServerContext";
import page from "./page";

// The real page reads the app's styles through Bun's `import.meta.dir`, which jest cannot load.
jest.mock("../ssr/ssr", () => ({
	renderHtml: (isAdmin: boolean, { data }: ArticlePageProps) =>
		isAdmin ? "admin page" : (data.pageError?.kind ?? data.articleProps.title),
}));

describe("DocPortal page", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;

	const open = (pathname: string) => {
		const url = new URL(`https://portal.example${pathname}`);
		const req = new DocportalApiRequest(new Request(url));
		return page(new ServerContext(url, req, new DocportalApiResponse(new Response()), app, commands));
	};

	beforeAll(async () => {
		// The jest setup stubs a `window` for the node environment that has no storage, which the page reads.
		Object.defineProperty(window, "sessionStorage", {
			value: { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} },
			configurable: true,
		});
		sandbox = createSandbox({
			"docs/.doc-root.yaml": docRoot("docs", "language: ru\nsupportedLanguages:\n  - ru\n  - en"),
			"docs/article.md": articleMd("Статья"),
			"docs/en/_index.md": articleMd("English"),
			"docs/en/article.md": articleMd("Article"),
			"administration/.doc-root.yaml": docRoot("administration"),
			"administration/guide.md": articleMd("Guide"),
		});
		({ app, commands } = await startServerApp(sandbox.root));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test.each([
		["an article", "/docs/article", "Статья"],
		["an article in English", "/docs/en/article", "Article"],
		["an article of a catalog whose name starts with admin", "/administration/guide", "Guide"],
	])("%s answers 200", async (_page, pathname, shown) => {
		const response = await open(pathname);

		expect(response.status).toBe(200);
		expect(await response.text()).toBe(shown);
	});

	test.each([
		["a missing article", "/docs/no-such-article", "article-not-found"],
		["a missing article in English", "/docs/en/no-such-article", "article-not-found"],
		["a missing catalog", "/nowhere/page", "catalog-not-found"],
	])("%s answers 404 with the not-found page", async (_page, pathname, shown) => {
		const response = await open(pathname);

		expect(response.status).toBe(404);
		expect(await response.text()).toBe(shown);
	});

	test.each(["/admin", "/admin/"])(
		"%s answers 200 with the admin page, though no catalog is named admin",
		async (pathname) => {
			const response = await open(pathname);

			expect(response.status).toBe(200);
			expect(await response.text()).toBe("admin page");
		},
	);
});
