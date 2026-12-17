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
    <choice to="loss" text="Not sure which of the cards it was, asks to block every card on the account" />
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

	catalogTest(
		"the reader drags the line between the steps and the map, keeps the width after a reload and resets it with a double click",
		async ({ catalogPage, sharedPage }) => {
			const map = sharedPage.getByRole("navigation", { name: "Scenario map" });
			const line = sharedPage.getByRole("separator", { name: "Drag to change the width of the map" });
			const mapWidth = async () => (await map.boundingBox()).width;
			await expect(map).toBeVisible();

			const before = await mapWidth();
			const box = await line.boundingBox();
			await sharedPage.mouse.move(box.x + box.width / 2, box.y + 50);
			await sharedPage.mouse.down();
			await sharedPage.mouse.move(box.x - 100, box.y + 50, { steps: 5 });
			await sharedPage.mouse.up();
			await expect.poll(mapWidth).toBeGreaterThan(before + 50);
			const dragged = await mapWidth();
			// The map gets the share the handle reports: a long answer does not hold the steps wider than theirs.
			const mapShare = 100 - Number(await line.getAttribute("aria-valuenow"));
			expect(dragged).toBeCloseTo((before * mapShare) / 45, -1);

			await catalogPage.goto("/scenario-read/talk");
			await expect.poll(mapWidth).toBeCloseTo(dragged, -1);

			await line.dblclick();
			await expect.poll(mapWidth).toBeCloseTo(before, -1);
		},
	);

	catalogTest("a link to a step opens the scenario on that step", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto("/scenario-read/talk#theft");
		await expect(sharedPage.getByText("Advise calling the police.")).toBeVisible();
	});
});
