/** @jest-environment node */
import { join } from "node:path";
import type { CommandTree } from "@app/commands";
import {
	articleMd,
	callAsPortal,
	createSandbox,
	docRoot,
	PortalUser,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import type Query from "@core/Api/Query";
import ConsoleLogger from "@ext/loggers/ConsoleLogger";
import createPortalMedia from "@ext/media/logic/createPortalMedia";

// The catalog read gate lets through whom `findResourceArticle` serves, as it does for the other files of an article.
describe("a video of an article, asked for on a portal by a reader of its section only", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;
	const sectionReader = new PortalUser({ catalogs: { docs: ["readers"] } });

	const OPEN: Query = { catalogName: "docs", articlePath: "docs/open/page.md", src: "./clip.mp4" };
	const CLOSED: Query = { catalogName: "docs", articlePath: "docs/closed/secret.md", src: "./secret.mp4" };

	beforeAll(async () => {
		sandbox = createSandbox({
			"docs/.doc-root.yaml": docRoot("docs"),
			"docs/open/_index.md": "---\ntitle: Open\nprivate:\n  - readers\n---\n",
			"docs/open/page.md": articleMd("Page", "[video:./clip.mp4:Demo]"),
			"docs/open/clip.mp4": "open video",
			"docs/closed/_index.md": "---\ntitle: Closed\nprivate:\n  - writers\n---\n",
			"docs/closed/secret.md": articleMd("Secret", "[video:./secret.mp4:Secret]"),
			"docs/closed/secret.mp4": "closed video",
		});
		({ app, commands } = await startServerApp(sandbox.root));
		// The test backend starts no portal media; a portal host does, and getUrl answers by it.
		const media = await createPortalMedia(new ConsoleLogger());
		app.portalMedia = media.stream;
		app.portalVideoFiles = media.files;
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	const getFile = (query: Query) => callAsPortal(app, commands, commands.article.video.getFile, sectionReader, query);
	const getUrl = (query: Query) => callAsPortal(app, commands, commands.article.video.getUrl, sectionReader, query);

	test("getFile serves the video an article of that section shows", async () => {
		expect(await getFile(OPEN)).toMatchObject({
			status: 200,
			result: { mime: "video/mp4", path: join(sandbox.root, "docs/open/clip.mp4") },
		});
	});

	test("getUrl answers for the video an article of that section shows", async () => {
		const { status, result } = await getUrl(OPEN);

		expect(status).toBe(200);
		expect(result).toEqual({ kind: "file", url: expect.any(String) });
		const url = new URL((result as { url: string }).url, "http://portal.test");
		expect(url.pathname).toBe("/api/article/video/getFile");
		expect(Object.fromEntries(url.searchParams)).toMatchObject({
			catalogName: OPEN.catalogName,
			articlePath: OPEN.articlePath,
			src: OPEN.src,
		});
	});

	test.each([
		["a video of another section", CLOSED],
		["a file the article does not show", { ...OPEN, src: "../closed/secret.mp4" }],
	])("getFile and getUrl refuse %s", async (_, query) => {
		expect((await getFile(query)).status).toBe(403);
		expect((await getUrl(query)).status).toBe(403);
	});
});
