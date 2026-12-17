/** The catalog files `gramax-cli build` puts on a site, run against the built CLI (`apps/cli/dist`). */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSite, listSiteFiles, prepareBuiltCli, writeArticle } from "../../../__testutils__/builtCli";

describe("catalog files of a built site", () => {
	let sandbox: string;

	beforeAll(() => {
		prepareBuiltCli();
	}, 600_000);

	beforeEach(() => {
		sandbox = mkdtempSync(join(tmpdir(), "cli-site-files-"));
	});

	afterEach(() => {
		rmSync(sandbox, { recursive: true, force: true });
	});

	it("takes only the fragments the articles show, nested ones and their images too", () => {
		const source = join(sandbox, "docs");
		const fragments = join(source, ".gramax/fragments");
		writeArticle(join(source, "article.md"), "Article", '<fragment id="shown"/>');
		writeFileSync(join(source, ".doc-root.yaml"), "title: Docs\n");
		writeArticle(join(fragments, "shown.md"), "Shown", 'Shown text\n\n<fragment id="nested"/>');
		writeArticle(join(fragments, "nested.md"), "Nested", "Nested text ![](./nested.png)");
		writeArticle(join(fragments, "unused.md"), "Unused", "Unused text ![](./unused.png)");
		writeFileSync(join(fragments, "nested.png"), "png");
		writeFileSync(join(fragments, "unused.png"), "png");

		const out = join(sandbox, "out");
		buildSite(source, out);

		expect(listSiteFiles(out, join(out, "docs", ".gramax"), () => true)).toEqual([
			"docs/.gramax/fragments/nested.md",
			"docs/.gramax/fragments/nested.png",
			"docs/.gramax/fragments/shown.md",
		]);
	}, 180_000);

	it("leaves out the comments of the articles", () => {
		const source = join(sandbox, "docs");
		writeArticle(join(source, "article.md"), "Article", 'Text <comment id="1">phrase</comment> more');
		writeFileSync(join(source, ".doc-root.yaml"), "title: Docs\n");
		writeFileSync(
			join(source, "article.comments.yaml"),
			[
				"'1':",
				"  comment:",
				"    dateTime: '2026-11-27T09:00:00.000Z'",
				"    user:",
				"      mail: author@example.com",
				"      name: Comment Author",
				"    content: Comment text",
				"  answers: []",
				"",
			].join("\n"),
		);

		const out = join(sandbox, "out");
		buildSite(source, out);

		const files = listSiteFiles(out, out, () => true);
		expect(files.filter((file) => file.endsWith(".comments.yaml"))).toEqual([]);
		expect(files.filter((file) => readFileSync(join(out, file), "utf8").includes("author@example.com"))).toEqual(
			[],
		);
	}, 180_000);

	it("lists the catalog files it took for a copy of the site, by their paths in the catalog", () => {
		const source = join(sandbox, "docs");
		writeArticle(join(source, "guide/article.md"), "Article", '![](./shown.png)\n\n<fragment id="shown"/>');
		writeFileSync(join(source, ".doc-root.yaml"), "title: Docs\n");
		writeFileSync(join(source, "guide/shown.png"), "png");
		writeFileSync(join(source, "guide/neighbour.png"), "png");
		writeFileSync(join(source, "guide/article.comments.yaml"), "{}\n");
		writeArticle(join(source, ".gramax/fragments/shown.md"), "Shown", "Shown text");
		writeArticle(join(source, ".gramax/fragments/unused.md"), "Unused", "Unused text");

		const out = join(sandbox, "out");
		const list = join(sandbox, "site-files.json");
		buildSite(source, out, [`--site-files=${list}`]);

		expect(JSON.parse(readFileSync(list, "utf8"))).toEqual([
			".doc-root.yaml",
			".gramax/fragments/shown.md",
			"guide/article.md",
			"guide/shown.png",
		]);
	}, 180_000);
});
