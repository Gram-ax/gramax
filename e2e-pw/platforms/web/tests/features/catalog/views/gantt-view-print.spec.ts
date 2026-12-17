import { expect, type Page } from "@playwright/test";
import { PRINT_PREVIEW } from "@utils/budgets";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// Half a page of text and a Gantt taller than a page: the chart cannot fit after the text, nor on a page of its own.
const text = Array.from({ length: 20 }, (_, i) => `Paragraph ${i + 1}.`).join("\n\n");
const task = (n: number, day: number) =>
	`---\ntitle: Task ${n}\nproperties:\n  - id: start\n    value:\n      - "2026-10-${String(day).padStart(2, "0")}"\n---\n\nTask ${n}\n`;
const tasks = Object.fromEntries(
	Array.from({ length: 45 }, (_, i) => [`task-${i + 10}.md`, task(i + 1, (i % 20) + 10)]),
);

catalogTest.use({
	startUrl: "/gantt-print/plan",
	files: {
		"gantt-print": {
			"doc-root.yml":
				"title: Gantt Print\nproperties:\n  - id: start\n    name: Start\n    type: Date\n  - id: finish\n    name: Finish\n    type: Date\n",
			plan: {
				"_index.md": `---\ntitle: Plan\n---\n\n${text}\n\n<view defs="hierarchy=none" select="start,finish" display="Gantt"/>\n`,
				"api.md":
					'---\ntitle: API\nproperties:\n  - id: start\n    value:\n      - "2026-10-05"\n  - id: finish\n    value:\n      - "2026-10-09"\n---\n\nAPI\n',
				...tasks,
			},
		},
	},
});

const printPreview = (page: Page) => page.getByRole("region", { name: "Print preview" });

catalogTest.afterEach(async ({ sharedPage }) => {
	const close = printPreview(sharedPage).getByRole("button", { name: "Close" });
	if (await close.count()) await close.click();
	await expect(printPreview(sharedPage)).toHaveCount(0);
});

catalogTest("a Gantt view taller than the page is scaled into the page", async ({ sharedPage }) => {
	await expect(sharedPage.getByTestId("article-editor").getByText("10/5 – 10/9", { exact: true })).toBeVisible();

	await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
	const exportPopover = sharedPage.getByRole("dialog");
	await exportPopover.getByRole("radio", { name: "Export", exact: true }).click();
	await exportPopover.getByRole("tab", { name: "Catalog", exact: true }).click();
	await exportPopover.getByRole("radio", { name: "PDF", exact: true }).click();
	await sharedPage.getByRole("button", { name: /^Download PDF$/ }).click();
	await expect(printPreview(sharedPage)).toBeVisible({ timeout: PRINT_PREVIEW });

	const bar = printPreview(sharedPage).getByText("10/5 – 10/9", { exact: true });
	await expect(bar).toHaveCount(1);

	// A page clips what overflows it, so a chart taller than the page must be scaled into it, not cut off.
	const overflow = await printPreview(sharedPage)
		.getByRole("img")
		.filter({ hasText: "10/5 – 10/9" })
		.evaluate((svg) => {
			const page = svg.closest(".page-content") ?? svg.closest(".page");
			return svg.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom;
		});
	expect(overflow).toBeLessThanOrEqual(1);
});
