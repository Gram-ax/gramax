import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// A scenario shows one step at a time: a hit in another step opens that step instead of landing on a hidden text.

catalogTest.use({
	startUrl: "/scenario-search/start",
	files: {
		"scenario-search": {
			"doc-root.yml": "title: Scenario Search\nsyntax: XML\n",
			"start.md": "---\ntitle: Start\norder: 1\n---\n\nStart here.",
			"talk.md": `---
title: Talk
order: 2
---

<scenario>
  <step id="card" title="Card type">
    Ask which card it is.

    <choice to="theft" text="Stolen card" />
  </step>
  <step id="theft" title="Card theft">
    Advise calling the kumquat police.
  </step>
</scenario>
`,
		},
	},
});

catalogTest.describe("Scenario in search", () => {
	catalogTest("a hit in a hidden step opens that step", async ({ catalogPage, sharedPage }) => {
		const search = catalogPage.search();
		await search.open();
		await search.query("kumquat");
		await search.openResult(search.fragmentResult("kumquat"));

		await expect(sharedPage.getByText("Advise calling the kumquat police.")).toBeVisible();
		await expect(sharedPage.getByText("Ask which card it is.")).toBeHidden();
	});

	catalogTest("a step title is found and opens its step", async ({ catalogPage, sharedPage }) => {
		const search = catalogPage.search();
		await search.open();
		await search.query("Card theft");
		// A heading row carries no role, like an article row: its text is what identifies it.
		await search.openResult(search.articleResult("Card theft"));

		await expect(sharedPage.getByText("Advise calling the kumquat police.")).toBeVisible();
	});
});
