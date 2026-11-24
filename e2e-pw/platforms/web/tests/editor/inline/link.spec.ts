import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Link", () => {
	const linkExample = "https://www.lipsum.com";
	editorTest("delete link in article text properly dont move focus to link", async ({ editor }) => {
		await editor.type(linkExample);

		await editor.assertMarkdownContains(linkExample);

		await Promise.all(Array.from({ length: linkExample.length }, () => editor.press("Backspace")));

		await editor.assertMarkdown("");
	});

	editorTest("select word and apply link via inline toolbar", async ({ editor, catalogPage }) => {
		await editor.type("Hello");
		await editor.press("ControlOrMeta+Shift+ArrowLeft");

		// biome-ignore lint/plugin: the inline toolbar's role is not an ARIA role, so getByRole cannot reach it
		const inlineToolbar = catalogPage.raw.locator('[role="article-inline-toolbar"]');
		await expect(inlineToolbar).toBeVisible();
		await inlineToolbar.getByRole("button", { name: "Link", exact: true }).click();

		const linkInput = catalogPage.raw.getByPlaceholder("Enter link or search for articles");
		await expect(linkInput).toBeVisible();

		await editorTest.step("current article in link menu has selected state", async () => {
			await expect.soft(catalogPage.raw.getByRole("option", { name: "Untitled", selected: true })).toBeVisible();
		});

		await linkInput.fill(linkExample);

		await catalogPage.raw.keyboard.press("ArrowDown");
		await catalogPage.raw.getByRole("option", { selected: true }).click();

		await editor.press("Backspace");

		// biome-ignore lint/plugin: the link toolbar's role is not an ARIA role, so getByRole cannot reach it
		const linkToolbar = catalogPage.raw.locator('[role="link-toolbar"]');
		await expect(linkToolbar).toContainText(linkExample);
	});

	editorTest(
		"link syncs with text only when they match — extra char prevents sync until removed",
		async ({ editor, catalogPage }) => {
			const textWithExtra = `${linkExample}X`;

			await editor.type(textWithExtra);
			await editor.press("ControlOrMeta+Shift+ArrowLeft");

			// biome-ignore lint/plugin: the inline toolbar's role is not an ARIA role, so getByRole cannot reach it
			const inlineToolbar = catalogPage.raw.locator('[role="article-inline-toolbar"]');
			await expect(inlineToolbar).toBeVisible();
			await inlineToolbar.getByRole("button", { name: "Link", exact: true }).click();

			const linkInput = catalogPage.raw.getByPlaceholder("Enter link or search for articles");
			await expect(linkInput).toBeVisible();
			await linkInput.fill(linkExample);

			await catalogPage.raw.keyboard.press("ArrowDown");
			await catalogPage.raw.getByRole("option", { selected: true }).click();

			await editor.press("Backspace");

			// biome-ignore lint/plugin: the link toolbar's role is not an ARIA role, so getByRole cannot reach it
			const linkToolbar = catalogPage.raw.locator('[role="link-toolbar"]');
			await expect(linkToolbar).toContainText(linkExample);

			await editor.press("Backspace");

			await expect(linkToolbar).toContainText(linkExample.slice(0, -1));
		},
	);

	editorTest("edit link text in article also changes link if they're the same", async ({ editor, catalogPage }) => {
		await editor.pasteText(linkExample);

		await editor.assertMarkdownContains(linkExample);

		// biome-ignore lint/plugin: the link toolbar's role is not an ARIA role, so getByRole cannot reach it
		const linkToolbar = catalogPage.raw.locator('[role="link-toolbar"]');
		await expect(linkToolbar).toBeVisible();
		await expect(linkToolbar).toHaveText(linkExample);

		await editor.press("Backspace");

		await expect(linkToolbar).toHaveText(linkExample.slice(0, -1));
	});
});

const HEADING_ARTICLE_TITLE = "Article With Headings";
const FIRST_HEADING = "First Heading";
const SECOND_HEADING = "Second Heading";

const headingLinkTest = editorTest.extend({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": md`
				syntax: xml
			`,
			"with-headings.md": md`
				---
				title: ${HEADING_ARTICLE_TITLE}
				---

				# ${FIRST_HEADING}

				## ${SECOND_HEADING}
			`,
		},
	},
});

headingLinkTest.describe("Link headings submenu", () => {
	headingLinkTest(
		"a heading picked from an article's submenu becomes a link that opens scrolled to it",
		async ({ editor, catalogPage }) => {
			await editor.type("Hello");
			await editor.press("ControlOrMeta+Shift+ArrowLeft");

			// biome-ignore lint/plugin: the inline toolbar's role is not an ARIA role, so getByRole cannot reach it
			const inlineToolbar = catalogPage.raw.locator('[role="article-inline-toolbar"]');
			await expect(inlineToolbar).toBeVisible();
			await inlineToolbar.getByRole("button", { name: "Link", exact: true }).click();

			await expect(catalogPage.raw.getByPlaceholder("Enter link or search for articles")).toBeVisible();

			const headingsMenu = catalogPage.raw.getByTestId("dropdown-content");

			await headingLinkTest.step("opening an article's headings submenu lists its headings", async () => {
				const articleRow = catalogPage.raw.getByRole("option", { name: HEADING_ARTICLE_TITLE });
				await expect(articleRow).toBeVisible();
				// biome-ignore lint/plugin: the chevron that opens the headings submenu has no accessible name yet
				await articleRow.locator("button").click();

				await expect(headingsMenu).toBeVisible();
				await expect.soft(headingsMenu).toContainText(FIRST_HEADING);
				await expect(headingsMenu).toContainText(SECOND_HEADING);
				await expect.soft(headingsMenu).not.toContainText("No links");
			});

			await headingLinkTest.step(
				"picking a heading applies a link that points at that exact heading",
				async () => {
					await headingsMenu.getByText(SECOND_HEADING, { exact: true }).click();

					// The href must carry the exact heading anchor (built from the heading text, see
					// getChildTextId), not just a bare link to the article.
					await editor.assertMarkdownContains(/\[Hello\]\([^)]*#second-heading\)/);
				},
			);

			await headingLinkTest.step(
				"opening the applied heading link navigates to and scrolls to that heading",
				async () => {
					// Picking a heading closes the search popover and re-selects the mark; nudging the
					// selection (same trick the other link tests use) is what makes the view toolbar reappear.
					await editor.press("Backspace");

					// biome-ignore lint/plugin: the link toolbar's role is not an ARIA role, so getByRole cannot reach it
					const linkToolbar = catalogPage.raw.locator('[role="link-toolbar"]');
					await expect(linkToolbar).toBeVisible();
					await linkToolbar.getByText(HEADING_ARTICLE_TITLE, { exact: false }).click();

					// GoToArticle does a client-side navigation carrying the "#second-heading" anchor in the URL.
					await expect(catalogPage.raw).toHaveURL(/#second-heading/);

					// useScrollToArticleAnchor reads that anchor and scrollIntoView()s the matching heading
					// inside the article scroll container — this is what actually proves the link doesn't
					// just point at the article, but opens scrolled to the right heading.
					const scrollContainer = catalogPage.raw.getByTestId("article-scroll-container");
					await expect(scrollContainer.getByRole("heading", { name: SECOND_HEADING })).toBeInViewport();
				},
			);
		},
	);
});
