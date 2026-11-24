import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import SEOGenerator from "@ext/seoGenerator/SEOGenerator";
import { execSync } from "child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { utimes } from "fs/promises";
import { tmpdir } from "os";
import { join, resolve } from "path";

const rootPath = resolve(__dirname, "tests");
const articleChangedAt = new Date("2026-01-02T12:00:00Z");
const sourcePath = mkdtempSync(join(tmpdir(), "seo-portal-source-"));

const git = (cwd: string, cmd: string) => execSync(`git ${cmd}`, { cwd, stdio: "pipe" });

// The shape a docportal holds a catalog in: a clone without a work tree, read from git objects.
const cloneAsPortal = (name: string) => {
	git(sourcePath, "init -b master");
	git(sourcePath, "config user.email test@test.com");
	git(sourcePath, "config user.name test");
	writeFileSync(join(sourcePath, ".doc-root.yaml"), "title: Portal\n");
	writeFileSync(join(sourcePath, "intro.md"), "# Intro\n");
	git(sourcePath, "add -A");
	git(sourcePath, 'commit -m "intro"');

	mkdirSync(rootPath, { recursive: true });
	git(rootPath, `clone --no-checkout ${sourcePath} ${name}`);
	git(join(rootPath, name), "config core.bare true");
};

const sitemapOf = async (catalogName: string) => {
	const workspace = app.wm.current();
	const catalog = await workspace.getContextlessCatalog(catalogName);
	return new SEOGenerator(workspace).generateCatalogSitemap("https://docs.example.com", catalog);
};

const locsOf = (sitemap: string) => Array.from(sitemap.matchAll(/<loc>([^<]*)<\/loc>/g), ([, loc]) => loc);

let app: Application;

describe("SEOGenerator", () => {
	beforeAll(async () => {
		process.env.ROOT_PATH = rootPath;
		const dfp = new DiskFileProvider(new Path(rootPath));
		await dfp.write(new Path("docs/.doc-root.yaml"), "");
		await dfp.write(new Path("docs/article.md"), "# Article\n");
		await dfp.write(new Path("docs/section/_index.md"), "# Section\n");
		await dfp.write(new Path("docs/section/inner.md"), "# Inner\n");
		await dfp.write(new Path("docs/section/deeper/_index.md"), "# Deeper\n");
		await dfp.write(new Path("docs/section/deeper/leaf.md"), "# Leaf\n");
		await dfp.write(new Path("docs/epoch.md"), "# Epoch\n");
		await utimes(resolve(rootPath, "docs/article.md"), articleChangedAt, articleChangedAt);
		await utimes(resolve(rootPath, "docs/epoch.md"), 0, 0);
		cloneAsPortal("portal");

		app = await getApp();
	});

	afterAll(async () => {
		await app.wm.current().getFileProvider().delete(new Path("."));
		rmSync(sourcePath, { recursive: true, force: true });
		delete global.app;
	});

	test("dates an article in the catalog sitemap by the last change of its file", async () => {
		const sitemap = await sitemapOf("docs");

		expect(sitemap).toMatch(/<loc>[^<]*\/article<\/loc>\s*<lastmod>2026-01-02<\/lastmod>/);
	});

	test("lists every item of the catalog once, however deep it lies", async () => {
		const locs = locsOf(await sitemapOf("docs"));

		expect(locs.sort()).toEqual([
			"https://docs.example.com/docs/article",
			"https://docs.example.com/docs/epoch",
			"https://docs.example.com/docs/section",
			"https://docs.example.com/docs/section/deeper",
			"https://docs.example.com/docs/section/deeper/leaf",
			"https://docs.example.com/docs/section/inner",
		]);
	});

	test("gives no date to a file whose modification time is the epoch", async () => {
		const sitemap = await sitemapOf("docs");

		expect(sitemap).toMatch(/<loc>[^<]*\/epoch<\/loc>\s*<\/url>/);
		expect(sitemap).not.toContain("<lastmod>1970-01-01</lastmod>");
	});

	test("gives no date to an article of a catalog held without a work tree", async () => {
		const sitemap = await sitemapOf("portal");

		expect(sitemap).toMatch(/<loc>[^<]*\/portal\/intro<\/loc>\s*<\/url>/);
		expect(sitemap).not.toContain("<lastmod>");
	});
});
