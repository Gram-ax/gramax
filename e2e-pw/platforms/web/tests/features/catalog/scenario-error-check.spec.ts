import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/scenario-check/talk",
	files: {
		"scenario-check": {
			"doc-root.yml": "title: Scenario Check\nsyntax: XML\n",
			"talk.md": `---
title: Talk
---

<scenario>
  <step id="card" title="Card type">
    Ask which card it is.

    <choice text="Stolen card" />
  </step>
  <step id="forgotten" title="Forgotten step">
    Nobody gets here.
  </step>
</scenario>
`,
		},
	},
});

catalogTest("The error check lists the scenario errors of an article", async ({ sharedPage }) => {
	await sharedPage.getByTestId("catalog-actions").click();
	await sharedPage.getByRole("menuitem", { name: "Check for errors" }).click();

	const dialog = sharedPage.getByRole("dialog");
	await dialog.getByRole("button", { name: "Scenarios" }).click();
	await expect(dialog.getByRole("heading", { name: "Scenarios" })).toBeVisible();
	await expect(dialog.getByText("Card type → Stolen card")).toBeVisible();
	await expect(dialog.getByText("Forgotten step")).toBeVisible();
});
