import { expect, type Page } from "@playwright/test";
import { BUSY_DRAIN, GIT_SYNC } from "@utils/budgets";
import { commitToRemote, getProject } from "@utils/gitlab";
import { gotoWhenReady } from "@utils/navigation";
import { getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { holdRequest } from "@web/utils/holdRequest";
import { prepareLinkedCatalog, remoteCatalogUrl } from "./catalog-setup";

// A colleague's link leads to an article that is in the repository but not yet in this clone. The page
// opened on it asks the repository first, so until the answer it must not say the article does not exist.

const NEW_ARTICLE = "new-article";
const NEW_TEXT = "An article a colleague has just published";

const NOT_FOUND = "Article not found";
const LOOKING = "Looking for the article in the repository";

const holdGit = (page: Page) => holdRequest(page, (url) => url.href.includes("upload-pack"));

/**
 * What the page ever showed, commit by commit: a 404 rendered for an instant, painted or not, is a flicker the
 * reader may see, and must fail.
 */
const recordFrames = (page: Page) =>
	page.addInitScript(
		(markers) => {
			const seen: string[] = [];
			(window as unknown as { framesSeen: string[] }).framesSeen = seen;
			const record = () => {
				const texts = Array.from(document.querySelectorAll("body *"))
					.filter((element) => !element.childElementCount)
					.map((element) => element.textContent?.trim());
				for (const marker of markers) if (texts.includes(marker) && !seen.includes(marker)) seen.push(marker);
			};
			new MutationObserver(record).observe(document, { childList: true, characterData: true, subtree: true });
		},
		[NOT_FOUND, LOOKING],
	);

const framesSeen = (page: Page) => page.evaluate(() => (window as unknown as { framesSeen: string[] }).framesSeen);

test("a link to an article that is only in the repository shows the search, then the article", async ({
	catalogPage,
	sharedPage,
	tempRepoName,
}) => {
	await prepareLinkedCatalog(catalogPage, sharedPage, { name: tempRepoName });
	const project = await getProject(`${getTestRepoInfoFromEnv().tempGroup}/${tempRepoName}`);
	// The link opens in its own tab. Stop the setup tab's background fetches against the shared clone.
	const reader = await sharedPage.context().newPage();
	try {
		await expect
			.poll(() => sharedPage.evaluate(() => window.appBusy?.().counts.sync ?? 0), { timeout: BUSY_DRAIN })
			.toBe(0);
		await sharedPage.goto("about:blank");
		await commitToRemote(
			project.id,
			[{ action: "create", filePath: `${NEW_ARTICLE}.md`, content: `---\ntitle: New\n---\n\n${NEW_TEXT}\n` }],
			"e2e: publish a new article",
		);

		await recordFrames(reader);
		const git = await holdGit(reader);
		await gotoWhenReady(reader, remoteCatalogUrl(tempRepoName, NEW_ARTICLE));

		await expect(reader.getByText(LOOKING, { exact: true })).toBeVisible();

		await git.release();
		await expect(reader.getByText(NEW_TEXT, { exact: true })).toBeVisible({ timeout: GIT_SYNC });
		expect(await framesSeen(reader)).toEqual([LOOKING]);
	} finally {
		await reader.close();
		await catalogPage.goto("/");
	}
});

test("a link to an article that is in neither says so once the catalog is in sync", async ({
	catalogPage,
	sharedPage,
	tempRepoName,
}) => {
	await prepareLinkedCatalog(catalogPage, sharedPage, { name: tempRepoName });

	await gotoWhenReady(sharedPage, remoteCatalogUrl(tempRepoName, "no-such-article"));

	await expect(sharedPage.getByText(NOT_FOUND, { exact: true })).toBeVisible({ timeout: GIT_SYNC });
	await expect(sharedPage.getByText(/The catalog is in sync with the repository/)).toBeVisible();
});
