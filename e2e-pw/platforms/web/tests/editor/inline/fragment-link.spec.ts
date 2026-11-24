import { expect } from "@playwright/test";
import { HOVER_REVEAL } from "@utils/budgets";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

const FRAGMENT_ID = "my-fragment";
const FRAGMENT_TITLE = "My Fragment";
const FRAGMENT_TEXT = "fragment content";

type FragmentFixture = {
	applyFragmentLink: null;
	typeAndSelect: null;
};

const fragmentTest = editorTest.extend<FragmentFixture>({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": md`syntax: xml`,
			".gramax": {
				fragments: {
					[`${FRAGMENT_ID}.md`]: md`
						---
						title: ${FRAGMENT_TITLE}
						---

						${FRAGMENT_TEXT}
					`,
				},
			},
		},
	},

	typeAndSelect: async ({ editor }, use) => {
		await editor.type("Hello");
		await editor.press("ControlOrMeta+Shift+ArrowLeft");
		await use(null);
	},

	applyFragmentLink: async ({ catalogPage, typeAndSelect: _ }, use) => {
		// biome-ignore lint/plugin: the inline toolbar's role is not an ARIA role, so getByRole cannot reach it
		const inlineToolbar = catalogPage.raw.locator('[role="article-inline-toolbar"]');
		await expect(inlineToolbar).toBeVisible();
		await inlineToolbar.getByRole("button", { name: "Fragment link", exact: true }).click();

		const listItem = catalogPage.raw.getByRole("menuitem", { name: FRAGMENT_TITLE });
		await expect(listItem).toBeVisible();
		await listItem.click();
		await expect(listItem).not.toBeVisible();

		await use(null);
	},
});

fragmentTest.describe("Fragment-link", () => {
	fragmentTest(
		"unset fragment-link by clicking active button",
		async ({ applyFragmentLink: _, editor, catalogPage }) => {
			await editor.assertMarkdownContains(`<fragment-link id="${FRAGMENT_ID}">Hello</fragment-link>`);
			// Re-select to show toolbar with active button
			await editor.press("End");
			await editor.press("ControlOrMeta+Shift+ArrowLeft");
			// biome-ignore lint/plugin: the inline toolbar's role is not an ARIA role, so getByRole cannot reach it
			const inlineToolbar = catalogPage.raw.locator('[role="article-inline-toolbar"]');
			await expect(inlineToolbar).toBeVisible();
			await inlineToolbar.getByRole("button", { name: "Fragment link", exact: true }).click();
			await editor.assertMarkdown("Hello");
		},
	);

	fragmentTest(
		"apply fragment-link then reload — mark is preserved",
		async ({ applyFragmentLink: _, editor, catalogPage }) => {
			await editor.forceSave();

			await editor.reload();

			// The file is written before the reload and an unedited article is not saved again, so only
			// the editor itself shows whether the mark was read back from the file.
			// biome-ignore lint/plugin: the fragment-link mark is a plain span with no role, its id lives in a data attribute
			await expect(catalogPage.raw.locator(`[data-fragment-link="${FRAGMENT_ID}"]`)).toHaveText("Hello");
		},
	);

	fragmentTest(
		"hover over fragment-link shows fragment content in tooltip",
		async ({ applyFragmentLink: _, editor, catalogPage }) => {
			// Deselect so the inline toolbar is gone and hover works
			await editor.press("End");

			// biome-ignore lint/plugin: the fragment-link mark is a plain span with no role to select it by
			const fragmentLinkMark = catalogPage.raw.locator("span.fragment-link-mark");
			// biome-ignore lint/plugin: the article tooltip has no role to select it by
			const tooltip = catalogPage.raw.locator(".tooltip-article");
			// The first mouseover mounts the React tooltip; a later mousemove starts its open debounce.
			// Retry the real input until the visible DOM confirms both stages are ready.
			await expect(async () => {
				await fragmentLinkMark.hover();
				await fragmentLinkMark.dispatchEvent("mousemove");
				// Граница одной попытки: бюджет всей пары «навести и увидеть» — HOVER_REVEAL, потолок expect его бы перекрыл.
				await expect(tooltip).toBeVisible({ timeout: 750 });
			}).toPass({ timeout: HOVER_REVEAL });
			await expect(tooltip).toContainText(FRAGMENT_TEXT);
		},
	);

	fragmentTest(
		"fragment-link button is not shown with no selection",
		async ({ typeAndSelect: _, editor, catalogPage }) => {
			// biome-ignore lint/plugin: the inline toolbar's role is not an ARIA role, so getByRole cannot reach it
			const fragmentLinkButton = catalogPage.raw
				.locator('[role="article-inline-toolbar"]')
				.getByRole("button", { name: "Fragment link", exact: true });
			await expect(fragmentLinkButton).toBeVisible();

			// Move cursor to middle (no selection)
			await editor.press("Home");
			await editor.press("ArrowRight");

			await expect(fragmentLinkButton).not.toBeVisible();
		},
	);

	fragmentTest("pressing space after fragment-link unsets mark", async ({ applyFragmentLink: _, editor }) => {
		// Move to end of marked text then press space
		await editor.press("End");
		await editor.press("Space");

		// Text after space should not be inside fragment-link
		await editor.type("world");
		await editor.assertMarkdownContains(`<fragment-link id="${FRAGMENT_ID}">Hello</fragment-link> world`);
	});
});
