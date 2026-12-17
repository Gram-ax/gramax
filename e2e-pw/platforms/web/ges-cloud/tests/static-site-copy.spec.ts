import { readFileSync } from "node:fs";
import { expect, type Page, type Route } from "@playwright/test";
import { CATALOG_OPEN, GIT_CALL, GIT_PUBLISH } from "@utils/budgets";
import { catalogNav, navItem, reveal } from "@utils/catalogTree";
import { gotoWhenReady } from "@utils/navigation";
import { tarArchive } from "@utils/tar";
import { filesUnder } from "@web/utils/workspaceFiles";
import { gesCloudTest } from "../fixtures/gesCloud.fixture";
import { GesCloudPublishDialogPom } from "../pom/publishDialog.pom";
import { deletePublishedRepository, getWorkspaceGroup, readRepository } from "../utils/gitlab";
import { expectImageDisplayed, expectInLfs } from "../utils/image";

const IMAGE = readFileSync(new URL("../../tests/editor/content-block/data/img.png", import.meta.url));
const SITE_ID = "0123456789abcdef";

// As a catalog created in the web app writes it: attachments go to LFS.
const docRoot = (suffix: string) => `title: E2E Catalog ${suffix}\nlfs:\n  auto: true\n  exclude: []\n`;

const article = (title: string, body = "") => `---\ntitle: ${title}\n---\n\n${body}\n`;
const WITH_IMAGE = "![](./img.png)";

interface OfferedSite {
	scopePath: string;
	title?: string;
	/** The archive as GES sends it, already cut down to what a copy of the site takes; `.doc-root.yaml` is added. */
	files: Record<string, string | Buffer>;
}

interface OfferedCopy {
	catalogName: string;
	/** The repository the copy goes to when published: publishing preserves the copy's catalog name. */
	repositoryName: string;
	siteUrl: string;
	title: string;
}

interface StaticSiteCopyFixture {
	/** Answers the GES requests of a copy of the site `SITE_ID`. */
	offerSite: (site: OfferedSite) => Promise<OfferedCopy>;
	/** Answers that the site `SITE_ID` is not found. */
	offerMissingSite: () => Promise<void>;
	/**
	 * Publishes the open copy, which has a title and so goes out without the publish dialog, and returns its project
	 * path. The repository is removed after the test.
	 */
	publishCopy: (repositoryName: string) => Promise<string>;
}

const isGesRequest = (path: string) => (url: URL) => url.pathname === `/enterprise-cloud/catalog/${path}`;

// GES may live on another host than the organization, and the app asks it with credentials.
const fulfillFromGes = (route: Route, response: Parameters<Route["fulfill"]>[0]) => {
	const origin = route.request().headers().origin;
	const cors = origin ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" } : {};
	return route.fulfill({ ...response, headers: { ...response.headers, ...cors } });
};

const copyTest = gesCloudTest.extend<StaticSiteCopyFixture>({
	offerSite: async ({ member }, use) => {
		const routes: [(url: URL) => boolean, (route: Route) => Promise<void>][] = [];
		const route = async (matches: (url: URL) => boolean, handler: (route: Route) => Promise<void>) => {
			routes.push([matches, handler]);
			await member.page.route(matches, handler);
		};
		try {
			await use(async ({ scopePath, title: offeredTitle, files }) => {
				const suffix = Date.now().toString(36);
				// Publishing preserves `catalogName`, and cleanup deletes only repositories named `e2e-catalog-*`.
				const catalogName = `e2e-catalog-copy-${suffix}`;
				const title = offeredTitle ?? `E2E Catalog ${suffix}`;
				const siteUrl = `https://${SITE_ID}.sites.example/${catalogName}`;
				const archive = tarArchive({ ".doc-root.yaml": docRoot(suffix), ...files });
				await route(isGesRequest("static-site-copy"), (request) =>
					fulfillFromGes(request, { json: { catalogName, scopePath, url: siteUrl, title } }),
				);
				await route(isGesRequest("static-site-copy-archive"), (request) =>
					fulfillFromGes(request, { body: archive, contentType: "application/x-tar" }),
				);
				return { catalogName, repositoryName: catalogName, siteUrl, title };
			});
		} finally {
			for (const [matches, handler] of routes) await member.page.unroute(matches, handler);
		}
	},

	offerMissingSite: async ({ member }, use) => {
		const matches = isGesRequest("static-site-copy");
		const handler = (route: Route) => fulfillFromGes(route, { status: 404, json: {} });
		try {
			await use(() => member.page.route(matches, handler));
		} finally {
			await member.page.unroute(matches, handler);
		}
	},

	publishCopy: async ({ member }, use) => {
		const group = await getWorkspaceGroup(member.page);
		const projects: string[] = [];
		try {
			await use(async (repositoryName) => {
				projects.push(`${group}/${repositoryName}`);
				await new GesCloudPublishDialogPom(member.page).trigger.click();
				await member.page.waitForURL(
					(url) => url.pathname.includes(`/${encodeURIComponent(group)}/${repositoryName}/`),
					{
						timeout: GIT_PUBLISH,
					},
				);
				return `${group}/${repositoryName}`;
			});
		} finally {
			for (const project of projects) await deletePublishedRepository(member.page, project);
		}
	},
});

const copyDialog = (page: Page) => page.getByRole("dialog", { name: "Copy of the site" });

const openCopyLink = (page: Page, organizationUrl: string) =>
	gotoWhenReady(page, `${organizationUrl}/?copySite=${SITE_ID}`);

const copy = async (page: Page, siteUrl: string, title: string) => {
	const dialog = copyDialog(page);
	await expect(
		dialog.getByText(`A copy of “${title}” will appear in your organization as a local catalog.`),
	).toBeVisible();
	const siteLink = dialog.getByRole("link", { name: title });
	await expect(siteLink).toHaveAttribute("href", siteUrl);
	await expect(siteLink).toHaveAttribute("target", "_blank");
	await dialog.getByRole("button", { name: "Copy", exact: true }).click();
};

const catalogFiles = async (page: Page, catalogName: string) =>
	(await filesUnder(page, catalogName)).map((path) => path.slice(catalogName.length + 1)).sort();

/** Checks that the image of a published copy reached LFS whole. */
const expectImageInLfs = async (projectPath: string, imagePath: string) => {
	await expect(async () => {
		expect((await readRepository(projectPath)).paths).toContain(imagePath);
	}).toPass({ timeout: GIT_CALL });
	expect((await expectInLfs(projectPath, imagePath)).equals(IMAGE)).toBe(true);
};

copyTest.describe("GES Cloud copy of a published site", () => {
	// Every copy is published to the external GitLab through GES.
	copyTest.describe.configure({ timeout: 240_000 });

	copyTest("copies a section as the folder of a new catalog", async ({ member, offerSite, publishCopy }) => {
		const page = member.page;
		const { catalogName, repositoryName, siteUrl, title } = await offerSite({
			scopePath: "manual/guide",
			title: "Guide",
			files: {
				"manual/guide/_index.md": article("Guide", "About the guide."),
				"manual/guide/setup.md": article("Setup", WITH_IMAGE),
				"manual/guide/img.png": IMAGE,
				"manual/guide/advanced/_index.md": article("Advanced"),
			},
		});

		await openCopyLink(page, member.organizationUrl);
		await copy(page, siteUrl, title);

		await expect(navItem(page, "Guide")).toBeVisible({ timeout: CATALOG_OPEN });
		await reveal(page, "Guide", "Setup");
		await expect(navItem(page, "Advanced")).toBeVisible();
		expect(await catalogFiles(page, catalogName)).toEqual([
			".doc-root.yaml",
			"guide/_index.md",
			"guide/advanced/_index.md",
			"guide/img.png",
			"guide/setup.md",
		]);
		await navItem(page, "Setup").click();
		await expectImageDisplayed(page);

		await expectImageInLfs(await publishCopy(repositoryName), "guide/img.png");
	});

	copyTest("copies an article as a new catalog", async ({ member, offerSite, publishCopy }) => {
		const page = member.page;
		const { catalogName, repositoryName, siteUrl, title } = await offerSite({
			scopePath: "manual/guide/setup.md",
			title: "Setup",
			files: {
				"manual/guide/setup.md": article("Setup", WITH_IMAGE),
				"manual/guide/img.png": IMAGE,
			},
		});

		await openCopyLink(page, member.organizationUrl);
		await copy(page, siteUrl, title);

		await expect(navItem(page, "Setup")).toBeVisible({ timeout: CATALOG_OPEN });
		await expect(catalogNav(page).getByRole("listitem")).toHaveCount(1);
		expect(await catalogFiles(page, catalogName)).toEqual([".doc-root.yaml", "img.png", "setup.md"]);
		await navItem(page, "Setup").click();
		await expectImageDisplayed(page);

		await expectImageInLfs(await publishCopy(repositoryName), "img.png");
	});

	copyTest("copies a whole catalog as it is", async ({ member, offerSite, publishCopy }) => {
		const page = member.page;
		const { catalogName, repositoryName, siteUrl, title } = await offerSite({
			scopePath: "",
			files: {
				"intro.md": article("Intro", WITH_IMAGE),
				"img.png": IMAGE,
				"guide/_index.md": article("Guide"),
				"guide/setup.md": article("Setup"),
			},
		});

		await openCopyLink(page, member.organizationUrl);
		await copy(page, siteUrl, title);

		await expect(navItem(page, "Intro")).toBeVisible({ timeout: CATALOG_OPEN });
		await reveal(page, "Guide", "Setup");
		expect(await catalogFiles(page, catalogName)).toEqual([
			".doc-root.yaml",
			"guide/_index.md",
			"guide/setup.md",
			"img.png",
			"intro.md",
		]);
		await navItem(page, "Intro").click();
		await expectImageDisplayed(page);

		await expectImageInLfs(await publishCopy(repositoryName), "img.png");
	});

	copyTest("tells a site that cannot be copied", async ({ member, offerMissingSite }) => {
		const page = member.page;
		await offerMissingSite();

		await openCopyLink(page, member.organizationUrl);

		const dialog = copyDialog(page);
		await expect(dialog.getByText("The site is not found or cannot be copied.")).toBeVisible();
		await expect(dialog.getByRole("button", { name: "Copy", exact: true })).toHaveCount(0);
	});
});
