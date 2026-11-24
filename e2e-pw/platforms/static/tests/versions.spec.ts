/**
 * `gramax-cli build --versions` writes one site per catalog version under `versions/<ref>/` next to
 * the unversioned one, and the dropdown moves between them by opening the neighbouring site — a built
 * site has no server to ask. Everything here is checked against the real output the `static-e2e-pw`
 * job builds.
 */
import { expect, type Page } from "@playwright/test";
import { baseTest } from "@static/fixtures/base.fixture";
import { gotoWhenReady } from "@utils/navigation";

// The catalog the job builds. The fallback is what a local run against the same fixture produces.
const catalogName = process.env.GX_E2E_GIT_TEST_REPO ?? "catalog";

// A version of that catalog, named for the fixture's own tag. The dropdown test does not need it —
// it picks whatever the menu offers — but reaching a version site directly does.
const versionName = process.env.GX_E2E_STATIC_VERSION ?? "Z";

// A ref name may hold `#`, `%` or `"`: in a URL it goes one encoded segment at a time.
const versionSite = `/versions/${versionName.split("/").map(encodeURIComponent).join("/")}/${catalogName}`;
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Opens the version dropdown and answers with its entries.
 *
 * The layout renders the trigger twice — collapsed and expanded — and hides the one it is not using,
 * so the visible one is the one a reader can reach. The click is retried because a built site hydrates
 * after its HTML lands: the first click of a fresh document can arrive at a button that has no handler
 * yet, and nothing opens.
 */
const openVersions = async (page: Page) => {
	const trigger = page.getByTestId("switch-version-trigger").filter({ visible: true });
	const versions = page.getByRole("menuitemradio");

	await expect(async () => {
		await trigger.click();
		await expect(versions.first()).toBeVisible({ timeout: 5000 });
	}).toPass({ timeout: 30_000 });

	return versions;
};

baseTest("the root of the build opens the unversioned site", async ({ sharedPage }) => {
	await gotoWhenReady(sharedPage, "/");

	// Every site writes the root redirect and HEAD is built last, so the root belongs to the
	// unversioned site — the address people already have must not start pointing at a version.
	await expect(sharedPage).toHaveURL(new RegExp(`/${catalogName}(/|$)`));
});

/**
 * Follows the first link in the catalog navigation and answers where it landed.
 *
 * A built site renders the next page in the browser instead of fetching it, and that recompute has
 * neither git nor the version resolver — which is exactly where a version site used to answer with a
 * blank page and the dropdown used to vanish. Nothing else in this file leaves a page any other way.
 */
const followFirstArticleLink = async (page: Page) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(String(error)));

	await page.getByRole("navigation").getByRole("link").first().click();
	await expect(page.getByTestId("switch-version-trigger").filter({ visible: true })).toBeVisible();

	return errors;
};

baseTest("an in-site link keeps the page and the version dropdown", async ({ sharedPage }) => {
	for (const site of [`/${catalogName}/`, `${versionSite}/`]) {
		await gotoWhenReady(sharedPage, site);
		await expect(sharedPage.getByTestId("switch-version-trigger").filter({ visible: true })).toBeVisible();

		const errors = await followFirstArticleLink(sharedPage);

		await expect(sharedPage.locator("body")).not.toBeEmpty();
		expect(errors, `${site} raised a page error on an in-site navigation`).toEqual([]);
	}
});

baseTest(
	"a version site lists the unversioned branch first, then a separator and the versions",
	async ({ sharedPage }) => {
		await gotoWhenReady(sharedPage, `/${catalogName}/`);
		const mainName = (await (await openVersions(sharedPage)).first().textContent())?.trim() ?? "";
		expect(mainName).not.toBe("");
		await sharedPage.keyboard.press("Escape");

		await gotoWhenReady(sharedPage, `${versionSite}/`);
		const entries = await openVersions(sharedPage);
		await expect(entries.first()).toHaveText(mainName);
		await expect(entries.filter({ hasText: new RegExp(`^${escapeRegExp(mainName)}$`) })).toHaveCount(1);
		await expect(sharedPage.getByRole("menu").getByRole("separator")).toHaveCount(1);
	},
);

baseTest("the version dropdown opens the neighbouring site", async ({ sharedPage }) => {
	await gotoWhenReady(sharedPage, `/${catalogName}/`);

	// By name, not by position: the entries follow the order the refs resolved in, and which one sits
	// where is not this test's subject.
	await (await openVersions(sharedPage)).filter({ hasText: new RegExp(`^${escapeRegExp(versionName)}$`) }).click();
	await expect(sharedPage).toHaveURL(new RegExp(`${escapeRegExp(versionSite)}(/|$)`));

	// Its own content, not the unversioned site served under another address.
	await expect(sharedPage.getByTestId("switch-version-trigger").filter({ visible: true })).toBeVisible();

	// And back: the way out of a version has to work too, or a reader who switched once is stuck.
	await (await openVersions(sharedPage)).first().click();
	await expect(sharedPage).toHaveURL(new RegExp(`/${catalogName}(/|$)`));
});
