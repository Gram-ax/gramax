import { expect, type Page } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import type CatalogPage from "@web/pom/catalog.page";

// Deleting the article on screen moves the reader to the item above it. The page used to re-read its
// own address first — the article just deleted — and drew "Article not found" while the next page was
// being read (gram-ax/gramax#933).

const NOT_FOUND = "Article not found";
const PAGE_READ_DELAY = 500;

catalogTest.use({
	files: {
		"delete-open": {
			"doc-root.yml": "title: Delete Open\n",
			"intro.md": "---\ntitle: Intro\norder: 1\n---\n\nintro body",
			guide: {
				"_index.md": "---\ntitle: Guide\norder: 2\n---\n\nguide body",
				"setup.md": "---\ntitle: Setup\norder: 1\n---\n\nsetup body",
				"usage.md": "---\ntitle: Usage\norder: 2\n---\n\nusage body",
			},
		},
	},
});

/**
 * Page reads answer late from here on, as they do in a large catalog. The not-found page lived for one
 * read of the next page, and a read that finishes without yielding lets React fold both updates into
 * one render: the 404 never reaches the screen. That is why the bug showed only sometimes, and why
 * the test does not count on the app's own speed to see it.
 */
const slowDownPageReads = (page: Page) =>
	page.evaluate((delay) => {
		type Read = (props: unknown) => Promise<unknown>;
		const w = window as unknown as { commands: { page: { getPageData: { do: Read } } } };
		const command = w.commands.page.getPageData;
		const read = command.do.bind(command) as Read;
		command.do = async (props) => {
			await new Promise((resolve) => setTimeout(resolve, delay));
			return read(props);
		};
	}, PAGE_READ_DELAY);

/**
 * Remembers whether the not-found page was ever drawn; the returned call reads the answer. A locator
 * checked after the move never sees a page that is already gone, so the watcher sits in the page from
 * before the delete.
 */
const watchNotFound = async (page: Page) => {
	const seen = await page.evaluateHandle((text) => {
		const state = { drawn: false };
		new MutationObserver((records) => {
			for (const record of records) {
				const nodes = record.type === "characterData" ? [record.target] : Array.from(record.addedNodes);
				if (nodes.some((node) => node.textContent?.includes(text))) state.drawn = true;
			}
		}).observe(document.body, { childList: true, characterData: true, subtree: true });
		return state;
	}, NOT_FOUND);
	return () => seen.evaluate((state) => state.drawn);
};

const openArticle = async (catalogPage: CatalogPage, path: string, body: string) => {
	await catalogPage.goto(path);
	await expect(catalogPage.page.getByText(body)).toBeVisible();
};

catalogTest.describe("Deleting the open article", () => {
	catalogTest("opens the article above it without drawing the not-found page", async ({ catalogPage }) => {
		await openArticle(catalogPage, "/delete-open/guide/usage", "usage body");
		await slowDownPageReads(catalogPage.page);
		const notFoundDrawn = await watchNotFound(catalogPage.page);

		await catalogPage.deleteNavItem("Usage");

		await expect(catalogPage.page).toHaveURL(/\/delete-open\/guide\/setup$/);
		await expect(catalogPage.page.getByText("setup body")).toBeVisible();
		await expect(catalogPage.navItem("Usage")).toHaveCount(0);
		expect(await notFoundDrawn(), "the not-found page is never drawn").toBe(false);
	});

	catalogTest("opens the parent section when the article is the first in it", async ({ catalogPage }) => {
		await openArticle(catalogPage, "/delete-open/guide/setup", "setup body");
		await slowDownPageReads(catalogPage.page);
		const notFoundDrawn = await watchNotFound(catalogPage.page);

		await catalogPage.deleteNavItem("Setup");

		await expect(catalogPage.page).toHaveURL(/\/delete-open\/guide$/);
		await expect(catalogPage.page.getByText("guide body")).toBeVisible();
		await expect(catalogPage.navItem("Setup")).toHaveCount(0);
		expect(await notFoundDrawn(), "the not-found page is never drawn").toBe(false);
	});

	catalogTest("leaves a deleted section that holds it for the item above the section", async ({ catalogPage }) => {
		await openArticle(catalogPage, "/delete-open/guide/usage", "usage body");
		await slowDownPageReads(catalogPage.page);
		const notFoundDrawn = await watchNotFound(catalogPage.page);

		await catalogPage.deleteNavItem("Guide");

		await expect(catalogPage.page).toHaveURL(/\/delete-open\/intro$/);
		await expect(catalogPage.page.getByText("intro body")).toBeVisible();
		await expect(catalogPage.navItem("Guide")).toHaveCount(0);
		expect(await notFoundDrawn(), "the not-found page is never drawn").toBe(false);
	});
});

catalogTest.describe("Deleting another article", () => {
	catalogTest("keeps the open article and drops the deleted one from the navigation", async ({ catalogPage }) => {
		await openArticle(catalogPage, "/delete-open/guide/usage", "usage body");

		await catalogPage.deleteNavItem("Setup");

		await expect(catalogPage.navItem("Setup")).toHaveCount(0);
		await expect(catalogPage.page).toHaveURL(/\/delete-open\/guide\/usage$/);
		await expect(catalogPage.page.getByText("usage body")).toBeVisible();
	});
});
