import { expect, type Locator, type Page } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const article = (title: string, properties: Record<string, string> = {}) => {
	const entries = Object.entries(properties);
	const block = entries.length
		? `properties:\n${entries.map(([id, value]) => `  - id: ${id}\n    value:\n      - "${value}"`).join("\n")}\n`
		: "";
	return `---\ntitle: ${title}\n${block}---\n\n${title}\n`;
};

catalogTest.use({
	startUrl: "/gantt-view/plan",
	files: {
		"gantt-view": {
			"doc-root.yml": [
				"title: Gantt View",
				"properties:",
				"  - id: start",
				"    name: Start",
				"    type: Date",
				"  - id: finish",
				"    name: Finish",
				"    type: Date",
				"  - id: team",
				"    name: Team",
				"    type: Enum",
				"    values:",
				"      - Backend",
				"      - Frontend",
				"",
			].join("\n"),
			plan: {
				"_index.md":
					'---\ntitle: Plan\n---\n\n<view defs="hierarchy=none" groupby="team" select="start,finish" display="Gantt"/>\n',
				"api.md": article("API", { start: "2026-10-05", finish: "2026-10-09", team: "Backend" }),
				"design.md": article("Design", { start: "2026-10-12", team: "Frontend" }),
				"later.md": article("Later"),
			},
		},
	},
});

const view = (page: Page) => page.getByTestId("article-editor");

const dayWidth = async (scope: Locator) => {
	const box = async (day: string) => (await scope.getByText(day, { exact: true }).first().boundingBox())!;
	const [first, second] = [await box("6"), await box("7")];
	return second.x - first.x;
};

const centerOf = async (locator: Locator) => {
	const box = (await locator.boundingBox())!;
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

catalogTest.describe("Gantt display of a view", () => {
	catalogTest(
		"draws an article from its start to its finish and one date as one day, and lists the articles without dates under the chart",
		async ({ sharedPage }) => {
			await expect.soft(view(sharedPage).getByText("10/5 – 10/9", { exact: true })).toBeVisible();
			await expect.soft(view(sharedPage).getByText("10/12 – 10/12")).toBeVisible();
			await expect.soft(view(sharedPage).getByText(/^backend$/i)).toBeVisible();

			await expect.soft(view(sharedPage).getByText("No dates:")).toBeVisible();
			await expect.soft(view(sharedPage).getByRole("link", { name: "Later" })).toBeVisible();
		},
	);

	catalogTest("moves an article's dates by a drag and keeps them", async ({ sharedPage }) => {
		const chart = view(sharedPage);
		await expect(chart.getByText("10/5 – 10/9", { exact: true })).toBeVisible();
		const width = await dayWidth(chart);
		const bar = await centerOf(chart.getByText("10/5 – 10/9", { exact: true }));

		await sharedPage.mouse.move(bar.x, bar.y);
		await sharedPage.mouse.down();
		await sharedPage.mouse.move(bar.x + width * 2, bar.y, { steps: 5 });
		await sharedPage.mouse.up();

		await expect(chart.getByText("10/7 – 10/11", { exact: true })).toBeVisible();
		await sharedPage.reload();
		await expect(view(sharedPage).getByText("10/7 – 10/11", { exact: true })).toBeVisible();
	});

	catalogTest("opens the article on a click on its bar", async ({ sharedPage }) => {
		await view(sharedPage).getByText("10/5 – 10/9", { exact: true }).click();

		await expect(sharedPage).toHaveURL(/\/gantt-view\/plan\/api$/);
	});

	catalogTest("gives an article dropped from «no dates» the day it lands on", async ({ sharedPage }) => {
		const chart = view(sharedPage);
		await expect(chart.getByText("10/5 – 10/9", { exact: true })).toBeVisible();
		const day = await centerOf(chart.getByText("14", { exact: true }).first());
		const svg = chart.getByRole("img").first();
		const box = (await svg.boundingBox())!;

		await chart.getByRole("link", { name: "Later" }).dragTo(svg, {
			targetPosition: { x: day.x - box.x, y: box.height / 2 },
		});

		await expect(chart.getByText("10/14 – 10/14")).toBeVisible();
		await expect(chart.getByText("No dates:")).toBeHidden();
	});
});
