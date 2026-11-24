import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import User from "@ext/security/logic/User/User";
import { execFileSync } from "child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { ArticleDataService } from "./ArticleDataService";

const rootPath = mkdtempSync(join(tmpdir(), "article-data-service-"));
const catalogPath = join(rootPath, "docs");

const git = (...args: string[]) =>
	execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: catalogPath, stdio: "pipe" });

const writeCatalog = (home: string) => {
	writeFileSync(join(catalogPath, ".doc-root.yaml"), 'title: Docs\nversions:\n  - "release-*"\n');
	writeFileSync(join(catalogPath, "home.md"), `---\ntitle: Home\n---\n\n${home}\n`);
};

// The application the cloud upload renders with: versioning is on, so the catalog resolves its versions.
describe("ArticleDataService: versions in the static page data", () => {
	let app: Application;

	beforeAll(async () => {
		mkdirSync(catalogPath);
		writeCatalog("Hello v1");
		git("init", "-q", "-b", "master");
		git("add", "-A");
		git("commit", "-qm", "v1");
		git("tag", "release-1.0");
		writeCatalog("Hello HEAD");
		git("add", "-A");
		git("commit", "-qm", "head");

		process.env.ROOT_PATH = rootPath;
		app = await getApp();
	});

	afterAll(() => {
		delete global.app;
		rmSync(rootPath, { recursive: true, force: true });
	});

	const advertisedVersions = async (options: { advertiseVersions?: boolean }) => {
		const catalog = await app.wm.current().getContextlessCatalog("docs");
		expect(catalog.props.resolvedVersions?.map((version) => version.name)).toContain("release-1.0");

		// A base user reads everything: CI sets GES_URL, whose anonymous user would read nothing.
		const ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), user: new User() };
		const { article } = await app.sitePresenterFactory.fromContext(ctx).getArticleByPathOfCatalog(["docs"]);
		const { catalogProps } = await new ArticleDataService(app, options).getArticlesPageData(
			ctx,
			catalog,
			article,
			"docs",
		);
		return catalogProps.resolvedVersions;
	};

	test("a site built without its version sites offers no versions to switch to", async () => {
		expect(await advertisedVersions({})).toBeNull();
	});

	test("a site built together with its version sites offers them", async () => {
		const versions = await advertisedVersions({ advertiseVersions: true });
		expect(versions?.map((version) => version.name)).toContain("release-1.0");
	});
});
