import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/gantt-settings/plan",
	files: {
		"gantt-settings": {
			"doc-root.yml": [
				"title: Gantt Settings",
				"properties:",
				"  - id: start",
				"    name: Start",
				"    type: Date",
				"  - id: finish",
				"    name: Finish",
				"    type: Date",
				"",
			].join("\n"),
			plan: {
				"_index.md": '---\ntitle: Plan\n---\n\n<view defs="hierarchy=none" display="Gantt"/>\n',
				"api.md":
					'---\ntitle: API\nproperties:\n  - id: start\n    value:\n      - "2026-10-05"\n  - id: finish\n    value:\n      - "2026-10-09"\n---\n\nAPI\n',
			},
		},
	},
});

catalogTest("a Gantt view takes its dates from the Start and Finish buttons", async ({ sharedPage }) => {
	const article = sharedPage.getByTestId("article-editor");
	await article.getByText("Choose the dates", { exact: true }).click();

	await sharedPage.getByRole("button", { name: "Start" }).click();
	await sharedPage.getByRole("menuitemradio", { name: "Start" }).click();
	await sharedPage.keyboard.press("Escape");
	await sharedPage.getByRole("button", { name: "End" }).click();
	await sharedPage.getByRole("menu").last().getByRole("menuitemradio", { name: "Finish" }).click();
	await sharedPage.keyboard.press("Escape");

	await expect(article.getByText("10/5 – 10/9", { exact: true })).toBeVisible();
	await sharedPage.getByRole("button", { name: "View", exact: true }).click();
	await expect(sharedPage.getByRole("menuitemradio", { name: "Gantt" })).toBeChecked();
});
