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
	// The steps only read the article and change nothing in it, so one load serves them all.
	catalogTest(
		"comments from the file are shown on text, on blocks and on icons",
		async ({ catalogPage, sharedPage }) => {
			await catalogPage.waitForLoad();

			await catalogTest.step("every comment in the article is shown where it was left", async () => {
				const shown = await sharedPage.evaluate(() =>
					[...document.querySelectorAll('[data-comment="true"]')].map((el) =>
						el.getAttribute("data-comment-id"),
					),
				);

				// 13 is the self-closing tag: it carries no comment and is dropped on read, and the article
				// still has to open — it used to turn into "structure could not be read" as a whole
				expect
					.soft([...new Set(shown)].sort((a, b) => Number(a) - Number(b)))
					.toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]);

				// ids 3 and 8 each stand in the article as two wrappers — one runs across a paragraph
				// boundary, the other holds a paragraph and the code block under it
				expect.soft(shown.filter((id) => id === "3")).toHaveLength(2);
				expect.soft(shown.filter((id) => id === "8")).toHaveLength(2);
			});

			await catalogTest.step("the code block, the note and the picture each carry their own", async () => {
				// biome-ignore lint/plugin: a block holds its comment only in data attributes, there is no role to select it by
				const blocks = sharedPage.locator('[data-comment-block="true"]');
				// biome-ignore lint/plugin: the code block, the note and the picture are told apart by their tags, none has a role of its own
				const blocksHolding = (inner: string) => blocks.filter({ has: sharedPage.locator(inner) });
				await expect.soft(blocksHolding("pre")).toHaveCount(2);
				await expect.soft(blocksHolding(".admonition")).toHaveCount(1);
				await expect.soft(blocksHolding("img")).toHaveCount(1);
			});

			await catalogTest.step("an icon inside a comment holds the id in its own attributes", async () => {
				// biome-ignore lint/plugin: the attributes are what is checked here, the icon has no role to select it by
				const icon = sharedPage.locator('[data-comment-id="11"][data-comment-inline="true"]');
				// that is what keeps the wrapper whole in the file instead of closing it on both sides
				await expect.soft(icon).toHaveCount(1);
			});
		},
	);
});
