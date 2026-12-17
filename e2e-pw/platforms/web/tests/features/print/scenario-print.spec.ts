import { PRINT_CATALOG, PRINT_PREVIEW } from "@utils/budgets";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";
import { expect, type Page } from "playwright/test";

/**
 * On paper a scenario is its whole map first, then every step in a row, each below the steps that lead to it, without
 * the path.
 * Runnable only because `NO_PRINT` (base.fixture) stops the export just before `window.print()`.
 */
catalogTest.use({
	startUrl: "/print-scenario/talk",
	files: {
		"print-scenario": {
			".doc-root.yml": "title: Print Scenario\nsyntax: xml\nsupportedLanguages: []\n",
			"_index.md": '---\ntitle: "Print Scenario"\n---\n\nRoot.\n',
			"talk.md": `---
title: "Talk"
---

<scenario>
  <step id="card" title="Card type">
    Ask which card it is.

    <choice to="theft" text="Stolen card" />
  </step>
  <step id="theft" title="Theft">
    Advise calling the police.
  </step>
</scenario>
`,
		} satisfies FileTree,
	},
});

catalogTest.setTimeout(120_000);

const printPreview = (page: Page) => page.getByRole("region", { name: "Print preview" });

catalogTest.afterEach(async ({ sharedPage }) => {
	const close = printPreview(sharedPage).getByRole("button", { name: "Close", exact: true });
	if (await close.count()) await close.click();
	await expect(printPreview(sharedPage)).toHaveCount(0, { timeout: PRINT_PREVIEW });
	await sharedPage.evaluate(() => localStorage.removeItem("exportPdfProps"));
});

catalogTest("A printed scenario has every step, with answers that name their steps", async ({ sharedPage }) => {
	await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
	const popover = sharedPage.getByRole("dialog");
	await popover.getByRole("radio", { name: "Export", exact: true }).click();
	await popover.getByRole("tab", { name: "Article", exact: true }).click();
	await popover.getByRole("radio", { name: "PDF", exact: true }).click();
	await popover.getByRole("button", { name: "Download PDF" }).click();
	const body = printPreview(sharedPage);
	await expect(body.getByRole("button", { name: "Close", exact: true })).toBeVisible({ timeout: PRINT_CATALOG });

	const titles = body.getByRole("heading", { level: 4 });
	await expect(titles).toHaveText(["Card type", "Theft"]);
	await expect(body.getByText("Ask which card it is.")).toBeVisible();
	await expect(body.getByText("Advise calling the police.")).toBeVisible();
	await expect(body.getByRole("link", { name: /Stolen card/ })).toBeVisible();
	await expect(body.getByRole("navigation", { name: "Scenario map" })).toHaveCount(0);
	await expect(body.getByRole("figure", { name: "Scenario map" })).toBeVisible();
});
