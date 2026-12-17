import { expect, type Locator, type Page } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { getSourceDataFromEnv, getTestRepoInfoFromEnv } from "@utils/source";
import { homeTest as test } from "@web/fixtures/home.fixture";
import { ClonePom } from "@web/pom/clone.pom";
import { holdRequest } from "@web/utils/holdRequest";

/**
 * The clones here are real. A spec cannot stop git at an event, so it holds the request that brings the
 * pack: the clone then stands as started. The card says «Loading» for a clone it found as an operation of
 * the application, and «Waiting for the server» for one it did not find — the two tell whether the card and
 * `storage/startClone` name the same operation.
 */

const source = getSourceDataFromEnv();
const repo = getTestRepoInfoFromEnv();
const CLONED_TITLE = "Автотест";

const isPackDownload = (url: URL) => url.pathname.endsWith("/git-upload-pack");

const cloneStatus = (page: Page): Promise<string | undefined> =>
	page.evaluate(async (name) => {
		const app = await window.app!;
		// `cloneSubject` of the app: a spec cannot import its runtime code.
		return app.operations.find("clone", JSON.stringify([app.wm.current().path(), name]))?.status;
	}, repo.testRepo);

/** A catalog that is being cloned is named after its folder: its own title arrives with its files. */
const cloningCard = (page: Page): Locator =>
	page.getByRole("button", { name: repo.testRepo }).filter({ has: page.getByRole("progressbar") });

const failedCard = (page: Page): Locator =>
	page.getByRole("button", { name: repo.testRepo }).filter({ hasText: "Error loading" });

const startClone = async (clone: ClonePom): Promise<void> =>
	clone.cloneWithNewStorage(source, { group: repo.group, repo: repo.testRepo });

test.use({ resetWorkspace: true });

test.describe("clone progress on the catalog card", () => {
	test("the card shows the clone as the application has it, and opens the catalog once it is cloned", async ({
		homePage,
		sharedPage,
	}) => {
		test.slow();
		const clone = new ClonePom(homePage);
		const pack = await holdRequest(sharedPage, isPackDownload);
		try {
			await startClone(clone);
			await expect.poll(pack.isHeld, { timeout: GIT_CALL }).toBe(true);

			const card = cloningCard(sharedPage);
			await expect(card.getByText("Loading", { exact: true })).toBeVisible();
			await expect(card.getByText("Waiting for the server")).toHaveCount(0);
			await expect(card.getByRole("button", { name: "Cancel" })).toBeVisible();
			expect(await cloneStatus(sharedPage)).toBe("running");
		} finally {
			await pack.release();
		}

		await clone.openCatalog(CLONED_TITLE);
		expect(await cloneStatus(sharedPage)).toBe("done");
	});

	test("the cross on the card cancels the clone, and the card leaves the home page", async ({
		homePage,
		sharedPage,
	}) => {
		const clone = new ClonePom(homePage);
		const pack = await holdRequest(sharedPage, isPackDownload);
		try {
			await startClone(clone);
			await expect.poll(pack.isHeld, { timeout: GIT_CALL }).toBe(true);
			const card = cloningCard(sharedPage);
			await expect(card.getByText("Loading", { exact: true })).toBeVisible();

			await card.getByRole("button", { name: "Cancel" }).click();
		} finally {
			await pack.release();
		}

		await expect.poll(() => cloneStatus(sharedPage), { timeout: GIT_CALL }).toBe("cancelled");
		await expect(cloningCard(sharedPage)).toHaveCount(0);
		await expect(failedCard(sharedPage)).toHaveCount(0);
		await expect(sharedPage.getByRole("button", { name: CLONED_TITLE })).toHaveCount(0);
	});

	test("a clone that failed leaves its error on the card", async ({ homePage, sharedPage }) => {
		const clone = new ClonePom(homePage);
		await sharedPage.route(isPackDownload, (route) => route.fulfill({ status: 500, body: "the storage is down" }));

		await startClone(clone);

		const card = failedCard(sharedPage);
		await expect(card).toBeVisible({ timeout: GIT_CALL });
		await expect(card.getByRole("progressbar")).toHaveCount(0);
		expect(await cloneStatus(sharedPage)).toBe("error");

		await card.click();
		await expect(sharedPage.getByRole("dialog", { name: "The Git storage returned an error" })).toBeVisible();
	});
});
