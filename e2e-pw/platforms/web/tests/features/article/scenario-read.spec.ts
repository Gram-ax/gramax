import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// A reader walks the scenario: the steps the editor shows under the cursor are the same ones the portal shows.

catalogTest.use({
	startUrl: "/scenario-read/talk",
	files: {
		"scenario-read": {
			"doc-root.yml": "title: Scenario Read\nsyntax: XML\n",
			"talk.md": `---
title: Talk
---

<scenario title="Card blocking">
  <step id="card" title="Card type">
    Ask which card it is.

    <choice to="loss" text="Lost card" />
    <choice to="theft" text="Stolen card" />
  </step>
  <step id="loss" title="Loss">
    Block the card.
  </step>
  <step id="theft" title="Theft">
    Advise calling the police.
  </step>
</scenario>
`,
		},
	},
	isReadOnly: true,
});

catalogTest.describe("Scenario for a reader", () => {
	catalogTest("an answer opens its step and the path row returns to the first step", async ({ sharedPage }) => {
		// The scenario names itself with its title alone.
		await expect.soft(sharedPage.getByText("Card blocking")).toBeVisible();
		await expect(sharedPage.getByText("Ask which card it is.")).toBeVisible();
		await sharedPage.getByRole("button", { name: /^Lost card/ }).click();
		await expect(sharedPage.getByText("Block the card.")).toBeVisible();
		await expect(sharedPage.getByText("Ask which card it is.")).toBeHidden();

		const row = sharedPage.getByRole("button", { name: /Card type · Lost card/ });
		await row.click();
		await expect(sharedPage.getByText("Ask which card it is.")).toBeVisible();
		await expect(row).toHaveCount(0);
	});

	catalogTest("Backspace returns to the previous step", async ({ sharedPage }) => {
		await sharedPage.getByRole("button", { name: /^Stolen card/ }).click();
		await expect(sharedPage.getByText("Advise calling the police.")).toBeVisible();
		await sharedPage.keyboard.press("Backspace");
		await expect(sharedPage.getByText("Ask which card it is.")).toBeVisible();
	});

	catalogTest("a step on the map opens it and the path keeps the jump", async ({ sharedPage }) => {
		const map = sharedPage.getByRole("navigation", { name: "Scenario map" });
		await map.getByRole("button", { name: "Theft" }).click();
		await expect(sharedPage.getByText("Advise calling the police.")).toBeVisible();
		await expect(sharedPage.getByRole("button", { name: /Card type · jump on the map/ })).toBeVisible();
	});

	catalogTest("a link to a step opens the scenario on that step", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto("/scenario-read/talk#theft");
		await expect(sharedPage.getByText("Advise calling the police.")).toBeVisible();
	});
});
