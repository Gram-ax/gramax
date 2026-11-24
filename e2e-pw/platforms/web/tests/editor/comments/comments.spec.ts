import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

/**
 * The catalog seeded here is the MR playground — the same folder the stand snippet unfolds, so the
 * demo and the test stay one set of files.
 *
 * What it guards: a comment lives in the article only as a wrapper, and a block holds it in its
 * attributes. Lose the wrapper on the way in and the body in `<article>.comments.yaml` is orphaned
 * without a word, so an article that arrives with comments in every form has to show every one of
 * them — including the three on blocks that could not carry a comment at all before.
 */
catalogTest.use({
	startUrl: "/commenting/prepared",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

catalogTest.describe("Comments that came from the file", () => {
	catalogTest("every comment in the article is shown where it was left", async ({ catalogPage, sharedPage }) => {
		await catalogPage.waitForLoad();

		const shown = await sharedPage.evaluate(() =>
			[...document.querySelectorAll('[data-comment="true"]')].map((el) => el.getAttribute("data-comment-id")),
		);

		// 13 is the self-closing tag: it carries no comment and is dropped on read, and the article
		// still has to open — it used to turn into "structure could not be read" as a whole
		expect([...new Set(shown)].sort((a, b) => Number(a) - Number(b))).toEqual([
			"1",
			"2",
			"3",
			"4",
			"5",
			"6",
			"7",
			"8",
			"9",
			"10",
			"11",
			"12",
		]);

		// ids 3 and 8 each stand in the article as two wrappers — one runs across a paragraph
		// boundary, the other holds a paragraph and the code block under it
		expect(shown.filter((id) => id === "3")).toHaveLength(2);
		expect(shown.filter((id) => id === "8")).toHaveLength(2);
	});

	catalogTest(
		"the code block, the note and the picture each carry their own",
		async ({ catalogPage, sharedPage }) => {
			await catalogPage.waitForLoad();

			const blocks = sharedPage.locator('[data-comment-block="true"]');
			await expect(blocks.filter({ has: sharedPage.locator("pre") })).toHaveCount(2);
			await expect(blocks.filter({ has: sharedPage.locator(".admonition") })).toHaveCount(1);
			await expect(blocks.filter({ has: sharedPage.locator("img") })).toHaveCount(1);
		},
	);

	catalogTest("an icon inside a comment holds the id in its own attributes", async ({ catalogPage, sharedPage }) => {
		await catalogPage.waitForLoad();

		// that is what keeps the wrapper whole in the file instead of closing it on both sides
		await expect(sharedPage.locator('[data-comment-id="11"][data-comment-inline="true"]')).toHaveCount(1);
	});
});
