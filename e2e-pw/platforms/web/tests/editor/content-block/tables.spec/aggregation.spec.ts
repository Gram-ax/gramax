import { expect, type Page } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const tableWithHeader = (method: string, values: number[]) =>
	[
		`<table header="row">`,
		`<tr>`,
		`<td aggregation="${method}">`,
		``,
		`Col`,
		``,
		`</td>`,
		`</tr>`,
		...values.map((v) => `<tr>\n<td>\n\n${v}\n\n</td>\n</tr>`),
		`</table>`,
	].join("\n");

const tableNoHeader = (method: string, values: number[]) =>
	[
		`<table header="none">`,
		`<tr>`,
		`<td aggregation="${method}">`,
		``,
		`${values[0]}`,
		``,
		`</td>`,
		`</tr>`,
		...values.slice(1).map((v) => `<tr>\n<td>\n\n${v}\n\n</td>\n</tr>`),
		`</table>`,
	].join("\n");

// The tables here have one column, so a footer has one cell: a second footer would show as a second cell.
// biome-ignore lint/plugin: the aggregation footer is a bare tfoot with no accessible name to tell it from the body rows
const footerCells = (page: Page) => page.locator("tfoot td");

// What each method computes is covered by aggregation.unit.test.ts; here the footer is wired to the table.
editorTest.describe("Table aggregation", () => {
	editorTest("footer aggregates the column", async ({ editor, sharedPage }) => {
		await editorTest.step("sum", async () => {
			await editor.setMarkdown(tableWithHeader("sum", [10, 20, 30]));
			await expect.soft(footerCells(sharedPage).first()).toHaveText("60");
		});

		await editorTest.step("no header — first row is data", async () => {
			await editor.setMarkdown(tableNoHeader("sum", [10, 20, 30]));
			await expect.soft(footerCells(sharedPage).first()).toHaveText("60");
		});

		await editorTest.step("shows dash when no numeric data", async () => {
			await editor.setMarkdown(tableWithHeader("sum", []));
			await expect.soft(footerCells(sharedPage).first()).toHaveText("-");
		});
	});

	editorTest("footer recalculates as the table changes", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(tableWithHeader("sum", [10, 20]));
		await expect(footerCells(sharedPage).first()).toHaveText("30");

		await editorTest.step("recalculates after editing a cell", async () => {
			// The column fits its content, so the centre of the cell falls inside the text: go to the end before typing.
			await sharedPage.getByRole("cell", { name: "10", exact: true }).click();
			await sharedPage.keyboard.press("End");
			await sharedPage.keyboard.type("40");

			await expect(footerCells(sharedPage).first()).toHaveText("1,060");
		});

		await editorTest.step("single footer after adding a row", async () => {
			await sharedPage.getByTestId("table").hover();
			await sharedPage.getByTestId("qa-add-row-down").click();

			await expect.soft(footerCells(sharedPage)).toHaveCount(1);
		});

		await editorTest.step("recalculates after adding a row", async () => {
			await sharedPage.getByRole("cell", { name: "20", exact: true }).click();
			await sharedPage.keyboard.press("ArrowDown");
			await sharedPage.keyboard.type("5");

			await expect(footerCells(sharedPage).first()).toHaveText("1,065");
		});
	});
});
