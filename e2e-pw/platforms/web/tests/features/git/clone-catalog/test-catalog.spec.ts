import { expect } from "@playwright/test";
import { Dropdown } from "@shared-pom/atoms/dropdown";
import { getSourceDataFromEnv, getTestRepoInfoFromEnv } from "@utils/source";
import { homeTest as test } from "@web/fixtures/home.fixture";
import { ClonePom } from "@web/pom/clone.pom";
import { hookHomePage } from "@web/utils/hookPages";

// Isolated by hand: the hook below wipes the workspace the way `reset` does before an isolated file's
// first test, and `reset` then leaves the clone alone.
test.use({ isolated: false });

const source = getSourceDataFromEnv();
const repo = getTestRepoInfoFromEnv();

const catalogTitle = "Автотест";

test.describe
	.serial("test-catalog", () => {
		test.beforeAll(async ({ freshWorkspace, sharedPage, basePage, startUrl }, testInfo) => {
			test.setTimeout(testInfo.timeout * 3);
			await freshWorkspace();
			const homePage = await hookHomePage({ sharedPage, basePage, startUrl }, testInfo);

			const clone = new ClonePom(homePage);
			await clone.cloneWithNewStorage(source, {
				group: repo.group,
				repo: repo.testRepo,
			});
			await clone.openCatalog(catalogTitle);

			await sharedPage.getByRole("link", { name: catalogTitle }).click();
		});

		test("switch versions", async ({ basePage }) => {
			const page = basePage.raw;
			// The right navigation is collapsed at this viewport, so the trigger is an icon. The version
			// the page is on shows as the caption of the catalog logo in the header — the catalog name
			// with the version scope — and that caption is the observable end of a switch: the address
			// changes at the click, the page behind it lands later. The menu's checked item derives from
			// the same value. The menu is opened through Dropdown: it waits out the fade of the menu the
			// last click closed (whose dismiss layer would take the next click on the trigger for a click
			// outside) and clicks again if the menu did not open.
			const versions = new Dropdown(page, page.locator('[data-testid="switch-version-trigger"]:visible'));
			const shownCatalog = (name: string) => page.getByRole("img", { name, exact: true });

			await page.getByRole("button", { name: "Автотест" }).click();

			// master -> Z. Only refs the clone holds locally count as versions, and a fresh clone holds
			// `master` plus the tags — `x` and `test/g` stay remote-tracking here, so the branch legs of
			// this scenario belong to the bare clone the docportal serves
			// (platforms/docportal/tests/catalog/switch-versions.spec.ts).
			await versions.open();
			await page.getByRole("menuitemradio", { name: "Z" }).click();
			await basePage.assertNoModal();
			await expect(shownCatalog(`${repo.testRepo}:Z`)).toBeVisible();
			await expect.poll(() => basePage.url).toContain(`/${repo.testRepo}:Z`);

			// Navigation rows are buttons; only a row that is neither selected nor top-level wraps its
			// button in a link.
			await page.getByRole("button", { name: "Тег", exact: true }).click();
			await basePage.assertNoModal();
			await expect.poll(() => basePage.url).toContain(`/${repo.testRepo}:Z/teg`);

			// Z -> master: the version drops out of the address, the article stays open.
			await versions.open();
			await expect(page.getByRole("menuitemradio", { name: "Z", exact: true })).toHaveAttribute(
				"aria-checked",
				"true",
			);
			await page.getByRole("menuitemradio", { name: "master" }).click();
			await basePage.assertNoModal();
			await expect(shownCatalog(repo.testRepo)).toBeVisible();
			await expect.poll(() => basePage.url).toContain("/teg");
			await expect.poll(() => basePage.url).not.toContain(`${repo.testRepo}:`);
		});
	});
