import { createCommands } from "@app/commands";
import searchCommand from "@app/commands/search/searchCommand";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import * as xlsx from "@e965/xlsx";
import type { ResourceFilter } from "@ext/serach/Searcher";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import { readFileSync } from "fs";
import { resolve } from "path";

process.env.ROOT_PATH = resolve(__dirname, "search_resource_tests");
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));

const article = (title: string, body: string) => `---\ntitle: ${title}\n---\n\n${body}`;
const catalogRoot = (title: string) => `title: ${title}\nurl: ${title}\n`;

const docx = async ({ heading, body }: { heading?: string; body: string }): Promise<Buffer> => {
	const children = [];
	if (heading) children.push(new Paragraph({ text: heading, heading: HeadingLevel.HEADING_1 }));
	children.push(new Paragraph(body));
	return await Packer.toBuffer(new Document({ sections: [{ children }] }));
};

const sample = (name: string) => readFileSync(resolve(__dirname, "../modulith/resourceParse/worker/fixtures", name));

const spreadsheet = (cell: string): Buffer => {
	const book = xlsx.utils.book_new();
	xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([[cell]]), "Лист1");
	return xlsx.write(book, { type: "buffer", bookType: "xlsx" });
};

type Found = {
	embeddedLinkTitle?: { text: string }[];
	title?: { text: string }[];
	searchText?: string;
	items?: Found[];
};
const flatten = (items: Found[] = []): Found[] => items.flatMap((item) => [item, ...flatten(item.items)]);
const attachmentRowsOf = (results: Awaited<ReturnType<typeof searchCommand.do>>) =>
	results
		.flatMap((r) => (r.type === "article" ? flatten(r.items as Found[]) : []))
		.filter((item) => item.embeddedLinkTitle)
		.map((item) => ({
			file: item.embeddedLinkTitle.map((x) => x.text).join(""),
			texts: flatten(item.items).map((x) => x.searchText ?? x.title?.map((y) => y.text).join("")),
		}));

const t = (text: string) => ({ type: "text", text });
const h = (text: string) => ({ type: "highlight", text });

const reindex = (app: Application) => app.searcherManager.getSearcher().updateIndex({ force: true });

const setupApp = async (): Promise<Application> => {
	delete global.app;
	delete global.commands;
	delete global.config;
	const app = await getApp();
	createCommands(app);
	// Resource indexing is gated on an enterprise workspace; flip the in-memory config so
	// the (plain) test workspace indexes resources without spinning up an EnterpriseWorkspace.
	const cfg = (await app.wm.current().config()) as { enterprise?: { gesUrl?: string } };
	cfg.enterprise = { ...cfg.enterprise, gesUrl: "http://test-ges" };
	await reindex(app);
	return app;
};

const search = (query: string, catalogName?: string, resourceFilter?: ResourceFilter) =>
	searchCommand.do({ ctx: new TestContext(), query, catalogName, resourceFilter });

const refPathsOf = (results: Awaited<ReturnType<typeof searchCommand.do>>) =>
	results.filter((r) => r.type === "article").map((r) => r.refPath);

describe("searchCommand resources", () => {
	beforeAll(async () => {
		await dfp.delete(p("."));
		await dfp.write(p("docsA/.doc-root.yaml"), catalogRoot("docsA"));
	});

	afterAll(async () => {
		await dfp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("resource body text is searchable and surfaces the linking article", async () => {
		await dfp.write(p("docsA/body.md"), article("Body Host", "attached [report](body.docx) file"));
		await dfp.write(p("docsA/body.docx"), await docx({ heading: "Quarterly Heading", body: "revenuemarker grew" }));

		await setupApp();
		const results = await search("revenuemarker", "docsA");

		expect(results).toEqual([
			{
				type: "article",
				refPath: "docsA/body.md",
				isRecommended: false,
				catalog: { name: "docsA", title: "docsA", url: "/docsA" },
				title: [t("Body Host")],
				url: "/docsA/body",
				breadcrumbs: [],
				properties: [],
				items: [
					{
						type: "block",
						order: 2,
						title: [t("report")],
						embeddedLinkTitle: [t("body.docx")],
						score: expect.any(Number),
						items: [
							{
								type: "block",
								order: 1,
								title: [t("Quarterly Heading")],
								score: expect.any(Number),
								items: [
									{
										type: "paragraph",
										order: 1,
										items: [h("revenuemarker"), t(" grew")],
										score: expect.any(Number),
										searchText: "revenuemarker grew",
									},
								],
							},
						],
					},
				],
			},
		]);
	});

	test("resource heading text is searchable", async () => {
		await dfp.write(p("docsA/heading.md"), article("Heading Host", "see [spec](heading.docx)"));
		await dfp.write(
			p("docsA/heading.docx"),
			await docx({ heading: "architecturemarker overview", body: "plain body" }),
		);

		await setupApp();
		const results = await search("architecturemarker", "docsA");

		expect(results).toEqual([
			{
				type: "article",
				refPath: "docsA/heading.md",
				isRecommended: false,
				catalog: { name: "docsA", title: "docsA", url: "/docsA" },
				title: [t("Heading Host")],
				url: "/docsA/heading",
				breadcrumbs: [],
				properties: [],
				items: [
					{
						type: "block",
						order: 2,
						title: [t("spec")],
						embeddedLinkTitle: [t("heading.docx")],
						score: expect.any(Number),
						items: [
							{
								type: "block",
								order: 1,
								title: [h("architecturemarker"), t(" overview")],
								score: expect.any(Number),
								items: [],
							},
						],
					},
				],
			},
		]);
	});

	test("resource is reindexed when its content changes", async () => {
		await dfp.write(p("docsA/changing.md"), article("Changing Host", "[doc](changing.docx)"));
		await dfp.write(p("docsA/changing.docx"), await docx({ body: "firstmarker content" }));

		const app = await setupApp();
		expect(refPathsOf(await search("firstmarker", "docsA"))).toEqual(["docsA/changing.md"]);

		await dfp.write(p("docsA/changing.docx"), await docx({ body: "secondmarker content" }));
		await reindex(app);

		expect(refPathsOf(await search("firstmarker", "docsA"))).toEqual([]);
		expect(refPathsOf(await search("secondmarker", "docsA"))).toEqual(["docsA/changing.md"]);
	});

	test("resource is removed from index when its file is deleted, article itself remains", async () => {
		await dfp.write(p("docsA/dropping.md"), article("Dropping Host", "ownbodymarker [doc](dropping.docx)"));
		await dfp.write(p("docsA/dropping.docx"), await docx({ body: "resourcemarker content" }));

		const app = await setupApp();
		expect(refPathsOf(await search("resourcemarker", "docsA"))).toEqual(["docsA/dropping.md"]);

		await dfp.delete(p("docsA/dropping.docx"));
		await reindex(app);

		expect(refPathsOf(await search("resourcemarker", "docsA"))).toEqual([]);
		expect(refPathsOf(await search("ownbodymarker", "docsA"))).toEqual(["docsA/dropping.md"]);
	});

	test("resource is searchable from homepage search without a catalog scope", async () => {
		await dfp.write(p("docsA/home.md"), article("Home Host", "[doc](home.docx)"));
		await dfp.write(p("docsA/home.docx"), await docx({ body: "homemarker content" }));

		await setupApp();
		expect(refPathsOf(await search("homemarker"))).toEqual(["docsA/home.md"]);
	});

	test("attachment text only returns articles outside hidden sections", async () => {
		await dfp.write(p("docsA/hidden/_index.md"), "---\ntitle: Hidden\nhidden: true\n---\n");
		await dfp.write(p("docsA/hidden/child/_index.md"), article("Child", ""));
		await dfp.write(p("docsA/hidden/child/deep.md"), article("Deep Host", "[doc](hidden.docx)"));
		const document = await docx({ body: "attachmentvisibilitymarker content" });
		await dfp.write(p("docsA/hidden/child/hidden.docx"), document);
		await dfp.write(p("docsA/visible.md"), article("Visible Host", "[doc](visible.docx)"));
		await dfp.write(p("docsA/visible.docx"), document);

		await setupApp();

		expect(refPathsOf(await search("attachmentvisibilitymarker", "docsA", "only"))).toEqual(["docsA/visible.md"]);
	});

	test("spreadsheet cell text is searchable as an attachment row, a row per index item", async () => {
		await dfp.write(p("docsA/tariffs.md"), article("Tariffs Host", "see [tariffs](tarify.xlsx)"));
		await dfp.write(p("docsA/tarify.xlsx"), sample("tarify.xlsx"));

		await setupApp();

		expect(attachmentRowsOf(await search("creditmarker", "docsA"))).toEqual([
			{ file: "tarify.xlsx", texts: ["Кредитные", "Золотая | 99 ₽ | creditmarker"] },
		]);
		expect(attachmentRowsOf(await search("hiddensheetmarker", "docsA"))).toEqual([]);
	});

	test.each([
		["tarify.xls", "legacyexcelmarker"],
		["tarify.ods", "odsmarker"],
	])("%s cell text is searchable", async (name, marker) => {
		const host = name.replace(".", "-");
		await dfp.write(p(`docsA/${host}.md`), article(`${host} Host`, `[file](${name})`));
		await dfp.write(p(`docsA/${name}`), sample(name));

		await setupApp();

		expect(attachmentRowsOf(await search(marker, "docsA")).map((row) => row.file)).toEqual([name]);
	});

	test("presentation slide text is searchable under the slide show number", async () => {
		await dfp.write(p("docsA/training.md"), article("Training Host", "[deck](obuchenie.pptx)"));
		await dfp.write(p("docsA/obuchenie.pptx"), sample("obuchenie.pptx"));

		await setupApp();

		expect(attachmentRowsOf(await search("groupmarker", "docsA"))).toEqual([
			{ file: "obuchenie.pptx", texts: ["Слайд 4", "groupmarker"] },
		]);
		expect(attachmentRowsOf(await search("hiddenslidemarker", "docsA"))).toEqual([]);
	});

	test("the attachment filter keeps or drops the spreadsheet row", async () => {
		await dfp.write(p("docsA/filtered.md"), article("Filtered Host", "articlemarker [sheet](filtered.xlsx)"));
		await dfp.write(p("docsA/filtered.xlsx"), spreadsheet("filtermarker"));

		await setupApp();

		expect(attachmentRowsOf(await search("filtermarker", "docsA", "with"))).toHaveLength(1);
		expect(attachmentRowsOf(await search("filtermarker", "docsA", "only"))).toHaveLength(1);
		expect(refPathsOf(await search("filtermarker", "docsA", "without"))).toEqual([]);
		expect(refPathsOf(await search("articlemarker", "docsA", "only"))).toEqual([]);
	});

	test("a replaced spreadsheet is found by its new text only, a deleted one not at all", async () => {
		await dfp.write(p("docsA/replaced.md"), article("Replaced Host", "[sheet](replaced.xlsx)"));
		await dfp.write(p("docsA/replaced.xlsx"), spreadsheet("oldsheetmarker"));

		const app = await setupApp();
		expect(refPathsOf(await search("oldsheetmarker", "docsA"))).toEqual(["docsA/replaced.md"]);

		await dfp.write(p("docsA/replaced.xlsx"), spreadsheet("newsheetmarker"));
		await reindex(app);
		expect(refPathsOf(await search("oldsheetmarker", "docsA"))).toEqual([]);
		expect(refPathsOf(await search("newsheetmarker", "docsA"))).toEqual(["docsA/replaced.md"]);

		await dfp.delete(p("docsA/replaced.xlsx"));
		await reindex(app);
		expect(refPathsOf(await search("newsheetmarker", "docsA"))).toEqual([]);
	});

	test("an attachment with an upper-case extension is searchable", async () => {
		await dfp.write(p("docsA/upper.md"), article("Upper Host", "[report](REPORT.DOCX)"));
		await dfp.write(p("docsA/REPORT.DOCX"), await docx({ body: "uppercasemarker content" }));

		await setupApp();

		expect(attachmentRowsOf(await search("uppercasemarker", "docsA")).map((row) => row.file)).toEqual([
			"REPORT.DOCX",
		]);
	});

	test("a file of a format that is not parsed is found by its name as an attachment, not by its content", async () => {
		await dfp.write(p("docsA/rules.md"), article("Rules Host", "see [правила](reglament-2019.doc)"));
		await dfp.write(p("docsA/reglament-2019.doc"), "legacy word binary docinnermarker");

		await setupApp();

		expect(attachmentRowsOf(await search("reglament", "docsA", "only"))).toEqual([
			{ file: "reglament-2019.doc", texts: [] },
		]);
		expect(refPathsOf(await search("reglament", "docsA", "without"))).toEqual([]);
		expect(refPathsOf(await search("docinnermarker", "docsA"))).toEqual([]);
	});

	test("a password-protected spreadsheet is found by its name", async () => {
		await dfp.write(p("docsA/secret.md"), article("Secret Host", "[таблица](secret.xlsx)"));
		await dfp.write(p("docsA/secret.xlsx"), sample("secret.xlsx"));

		await setupApp();

		expect(attachmentRowsOf(await search("secret", "docsA", "only"))).toEqual([{ file: "secret.xlsx", texts: [] }]);
	});

	test("two links to one file give one attachment row", async () => {
		await dfp.write(
			p("docsA/twice.md"),
			article("Twice Host", "[first](twicefile.doc) and [second](twicefile.doc)"),
		);
		await dfp.write(p("docsA/twicefile.doc"), "binary");

		await setupApp();

		expect(attachmentRowsOf(await search("twicefile", "docsA", "only"))).toHaveLength(1);
	});

	test("a spreadsheet too large to read is found by its name", async () => {
		await dfp.write(p("docsA/huge.md"), article("Huge Host", "[таблица](hugesheet.xlsx)"));
		await dfp.write(p("docsA/hugesheet.xlsx"), sample("huge.xlsx"));

		await setupApp();

		expect(attachmentRowsOf(await search("hugesheet", "docsA", "only"))).toEqual([
			{ file: "hugesheet.xlsx", texts: [] },
		]);
		expect(refPathsOf(await search("creditmarker", "docsA"))).not.toContain("docsA/huge.md");
	});

	test("a file deleted from disk drops out of search while the link stays", async () => {
		await dfp.write(p("docsA/gone.md"), article("Gone Host", "[правила](gonefile.doc)"));
		await dfp.write(p("docsA/gonefile.doc"), "binary");

		const app = await setupApp();
		expect(attachmentRowsOf(await search("gonefile", "docsA", "only"))).toHaveLength(1);

		await dfp.delete(p("docsA/gonefile.doc"));
		await reindex(app);
		expect(attachmentRowsOf(await search("gonefile", "docsA", "only"))).toEqual([]);
	});

	test("a file drops out of search when its link is removed from the article", async () => {
		await dfp.write(p("docsA/unlinked.md"), article("Unlinked Host", "[sheet](unlinked.xlsx)"));
		await dfp.write(p("docsA/unlinked.xlsx"), spreadsheet("unlinkedmarker"));

		await setupApp();
		expect(attachmentRowsOf(await search("unlinkedmarker", "docsA", "only"))).toHaveLength(1);

		// The test app does not watch files, so a new app reads the edited article over the index kept on disk.
		await dfp.write(p("docsA/unlinked.md"), article("Unlinked Host", "nolinkmarker"));
		await setupApp();
		expect(refPathsOf(await search("nolinkmarker", "docsA"))).toEqual(["docsA/unlinked.md"]);
		expect(attachmentRowsOf(await search("unlinkedmarker", "docsA", "only"))).toEqual([]);
	});
});
