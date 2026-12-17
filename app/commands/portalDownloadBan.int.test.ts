/**
 * @jest-environment node
 */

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
import { ExportFormat } from "@ext/wordExport/ExportFormat";

describe("the download ban of a catalog on DocPortal", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;

	const reader = new PortalUser({
		catalogs: {
			banned: ["ReadCatalogContent"],
			open: ["ReadCatalogContent"],
			explicit: ["ReadCatalogContent"],
		},
	});

	const query = (catalogName: string) => ({
		catalogName,
		itemPath: `${catalogName.split(":")[0]}/page.md`,
		isCategory: "false",
		exportFormat: ExportFormat.docx,
	});

	const word = (catalogName: string) =>
		callAsPortal(app, commands, commands.word.getAsWordDocument, reader, query(catalogName));
	const errorElements = (catalogName: string) =>
		callAsPortal(app, commands, commands.word.getErrorElements, reader, query(catalogName));
	const printable = (catalogName: string) =>
		callAsPortal(app, commands, commands.item.getPrintableContent, reader, query(catalogName));

	beforeAll(async () => {
		sandbox = createSandbox({
			"banned/.doc-root.yaml": docRoot("banned", "portal:\n  download: false"),
			"banned/page.md": articleMd("Page", "Closed for download"),
			"open/.doc-root.yaml": docRoot("open"),
			"open/page.md": articleMd("Page", "Open for download"),
			"closed/.doc-root.yaml": docRoot("closed", "portal:\n  download: false"),
			"closed/page.md": articleMd("Page", "Closed for readers and for download"),
			"explicit/.doc-root.yaml": docRoot("explicit", "portal:\n  download: true"),
			"explicit/page.md": articleMd("Page", "Open for download"),
		});
		({ app, commands } = await startServerApp(sandbox.root));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test.each([
		["open", "without the property"],
		["explicit", "with download: true"],
	])("a catalog %s (%s) hands out the document, the pages and the unsupported elements", async (name) => {
		const docx = await word(name);
		const pages = await printable(name);
		const unsupported = await errorElements(name);

		expect([docx.status, pages.status, unsupported.status]).toEqual([200, 200, 200]);
		expect(docx.result?.length).toBeGreaterThan(0);
		expect(pages.result?.items.length).toBeGreaterThan(0);
	});

	test.each([
		["word", word],
		["item/getPrintableContent", printable],
		["word/getErrorElements", errorElements],
	])("%s refuses a catalog with downloads off", async (_, call) => {
		const response = await call("banned");

		expect(response.status).toBe(403);
		expect(JSON.stringify(response.body)).toContain("Скачивание запрещено");
		expect(response.result).toBeUndefined();
	});

	test.each([
		["its version", "banned:v1.0"],
		["its version after a tilde", "banned~v1.0"],
	])("a request naming the banned catalog by %s is refused with the reason", async (_, catalogName) => {
		const [pages, docx] = [await printable(catalogName), await word(catalogName)];

		expect([pages.status, docx.status]).toEqual([403, 403]);
		expect(JSON.stringify(pages.body)).toContain("Скачивание запрещено");
		expect(JSON.stringify(docx.body)).toContain("Скачивание запрещено");
	});

	test.each([
		["its name padded", " banned "],
		["its name encoded", "%62anned"],
		["its name as a path", "banned/page.md"],
	])(
		"a request naming the banned catalog by %s is refused anyway, for the command cannot find it",
		async (_, name) => {
			const [pages, docx] = [await printable(name), await word(name)];

			expect([pages.status, docx.status]).toEqual([403, 403]);
			expect(JSON.stringify(pages.body)).toContain("Скачивание запрещено");
			expect(JSON.stringify(docx.body)).toContain("Скачивание запрещено");
		},
	);

	describe("for a reader who may not read the banned catalog", () => {
		const stranger = new PortalUser({ catalogs: { open: ["ReadCatalogContent"] } });
		const visitor = new PortalUser({ signedIn: false });
		const call = (user: PortalUser) =>
			callAsPortal(app, commands, commands.item.getPrintableContent, user, query("closed"));

		test("the answer is the one of the read gate, not a hint at the setting of the catalog", async () => {
			const refused = await call(stranger);

			expect(refused.status).toBe(403);
			expect(JSON.stringify(refused.body)).not.toContain("Скачивание запрещено");
		});

		test("an anonymous visitor is asked to sign in", async () => {
			const refused = await call(visitor);

			expect(refused.status).toBe(401);
			expect(JSON.stringify(refused.body)).not.toContain("Скачивание запрещено");
		});

		test("a reader of the catalog is told that downloads are off", async () => {
			const refused = await callAsPortal(
				app,
				commands,
				commands.item.getPrintableContent,
				new PortalUser({ catalogs: { closed: ["ReadCatalogContent"] } }),
				query("closed"),
			);

			expect(refused.status).toBe(403);
			expect(JSON.stringify(refused.body)).toContain("Скачивание запрещено");
		});
	});

	test("a request naming a banned catalog among others is refused", async () => {
		const response = await callAsPortal(app, commands, commands.item.getPrintableContent, reader, {
			...query("open"),
			currentCatalogName: "banned",
		});

		expect(response.status).toBe(403);
	});

	test("the ban does not stop a reader from reading the article itself", async () => {
		const response = await callAsPortal(app, commands, commands.article.resource.getByPath, reader, {
			catalogName: "banned",
			fullResourcePath: "page.md",
		});

		expect(response.status).toBe(200);
	});
});
