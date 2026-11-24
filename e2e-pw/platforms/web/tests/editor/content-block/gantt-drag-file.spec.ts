import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { centerOf, dayGeometry, drag, gantt, PLAN } from "./ganttDrag";

catalogTest.use({
	startUrl: "/-/-/-/-/gantt-file/plan",
	files: {
		"gantt-file": {
			"doc-root.yml": "title: Gantt File\nsyntax: MarkdownIt\nsupportedLanguages: []\n",
			"plan.md": md`
				---
				title: Plan
				---

				[mermaid:./plan.mermaid]
			`,
			"plan.mermaid": PLAN,
		},
	},
});

catalogTest.describe("Gantt drag in a diagram file", () => {
	catalogTest("writes the move to the file and undoes it while selected", async ({ sharedPage }) => {
		const chart = gantt(sharedPage);
		await expect(chart).toBeVisible();
		const { width } = await dayGeometry(chart);

		await drag(sharedPage, await centerOf(chart.getByText(/^✓ 10\/1/)), width * 2);
		await expect(chart.getByText("✓ 10/3 – 10/7", { exact: true })).toBeVisible();

		await chart.getByText("Перенос статей", { exact: true }).click();
		await sharedPage.keyboard.press("ControlOrMeta+Z");
		await expect(chart.getByText("✓ 10/1 – 10/5", { exact: true })).toBeVisible();
	});

	catalogTest("keeps two quick drags and undoes both in a row", async ({ sharedPage }) => {
		const chart = gantt(sharedPage);
		await expect(chart).toBeVisible();
		const { width } = await dayGeometry(chart);
		const bar = await centerOf(chart.getByText(/^✓ 10\/1/));

		await drag(sharedPage, bar, width);
		await drag(sharedPage, { x: bar.x + width, y: bar.y }, width);
		await expect(chart.getByText("✓ 10/3 – 10/7", { exact: true })).toBeVisible();

		await chart.getByText("Перенос статей", { exact: true }).click();
		await sharedPage.keyboard.press("ControlOrMeta+Z");
		await sharedPage.keyboard.press("ControlOrMeta+Z");
		await expect(chart.getByText("✓ 10/1 – 10/5", { exact: true })).toBeVisible();
	});
});
