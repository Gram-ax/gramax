import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";
import { centerOf, dayGeometry, drag, gantt, PLAN } from "./ganttDrag";

editorTest.describe("Gantt drag in the article text", () => {
	editorTest.beforeEach(async ({ editor, sharedPage }) => {
		await editor.setMarkdown(`\`\`\`mermaid\n${PLAN}\n\`\`\``);
		await expect(gantt(sharedPage)).toBeVisible();
	});

	editorTest("moves a task by days and undoes it", async ({ editor, sharedPage }) => {
		const chart = gantt(sharedPage);
		const { width } = await dayGeometry(chart);

		await drag(sharedPage, await centerOf(chart.getByText(/^✓ 10\/1/)), width * 2);

		await editor.assertMarkdownContains("tz,    2026-10-03, 5d");
		await sharedPage.keyboard.press("ControlOrMeta+Z");
		await editor.assertMarkdownContains("tz,    2026-10-01, 5d");
	});

	editorTest("stretches a task by its right edge", async ({ editor, sharedPage }) => {
		const chart = gantt(sharedPage);
		const { width, startOf } = await dayGeometry(chart);
		const edge = await startOf("17");
		const { y } = await centerOf(chart.getByText(/^10\/9 – /));

		await drag(sharedPage, { x: edge - 2, y }, width * 2);

		await editor.assertMarkdownContains("move,  after inst, 10d");
	});

	editorTest("holds a task after another in place", async ({ editor, sharedPage }) => {
		const chart = gantt(sharedPage);
		const { width } = await dayGeometry(chart);
		const bar = await centerOf(chart.getByText(/10\/8/));

		await sharedPage.mouse.move(bar.x, bar.y);
		await sharedPage.mouse.down();
		await sharedPage.mouse.move(bar.x + width * 2, bar.y, { steps: 5 });
		await expect(sharedPage.getByText("The task starts where «Анализ и ТЗ» says. Move that one")).toBeVisible();
		await sharedPage.mouse.up();

		await editor.assertMarkdownContains("inst,  after tz, 3d");
	});

	editorTest("moves a milestone to another day", async ({ editor, sharedPage }) => {
		const chart = gantt(sharedPage);
		const { width } = await dayGeometry(chart);
		// The date stands right of the diamond.
		const label = (await chart.getByText("10/20", { exact: true }).boundingBox())!;
		const milestone = { x: label.x - 12, y: label.y + label.height / 2 };

		await sharedPage.mouse.move(milestone.x, milestone.y);
		await sharedPage.mouse.down();
		await sharedPage.mouse.move(milestone.x + width, milestone.y, { steps: 5 });
		await expect(sharedPage.getByText("10/21", { exact: true }).last()).toBeVisible();
		await sharedPage.mouse.up();

		await editor.assertMarkdownContains("go,    2026-10-21, 0d");
	});

	editorTest("selects the diagram on a click without a move", async ({ sharedPage }) => {
		await gantt(sharedPage)
			.getByText(/^✓ 10\/1/)
			.click();

		await expect(sharedPage.getByRole("button", { name: "Edit" })).toBeVisible();
	});
});
