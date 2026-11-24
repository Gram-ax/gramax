import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

// A table that lost its rows. `<table>` opens two lines above the mistake, so a message naming the
// opening tag would send the author to a line that is fine.
const CELLS_LOST = ['<table header="row">', "", "Ячейка", "", "</table>"].join("\n");

// «Ячейка» is the third line of the body, and the body starts on line 5 of the file — four lines
// of properties sit above it. So the line of the file is 7, and that is the number every assertion
// here is about.
const FILE_LINE = "7";
const LINE_ABOVE = "6";

// The same mistake under an `<html>` block: `preParse` adds lines, so no line can be named.
const SHIFTED = ["<html>", "<div>x</div>", "</html>", "", CELLS_LOST].join("\n");

editorTest.describe("An article whose markup cannot be read says where to look", () => {
	editorTest("names the line the mistake is on", async ({ editor, sharedPage, basePage }) => {
		await editor.setMarkdown(CELLS_LOST, { skipAssertMarkdownValid: true });
		await basePage.waitForLoad();

		await expect(sharedPage.getByText("This article's markup could not be read")).toBeVisible();
		await expect(sharedPage.getByText("Gramax could not make sense of the markup on line")).toBeVisible();
		await expect(
			sharedPage.getByTestId("page-error-value").filter({ hasText: new RegExp(`^${FILE_LINE}$`) }),
		).toBeVisible();
	});

	editorTest("keeps the parser's own words under the fold", async ({ editor, sharedPage, basePage }) => {
		await editor.setMarkdown(CELLS_LOST, { skipAssertMarkdownValid: true });
		await basePage.waitForLoad();

		// Closed by default: the parser's vocabulary is for whoever asks for it, not for everyone.
		await expect(sharedPage.getByText("Parser message:")).toBeHidden();

		await sharedPage.getByText("Technical Details").click();

		// Inside the line that carries it: `table` also appears in the listing and the schema's complaint.
		const parserMessage = sharedPage.getByText("Parser message:");
		await expect(parserMessage).toBeVisible();
		await expect(parserMessage).toContainText("Failed to create node table");
	});

	editorTest("opens the source text on that line, in the same window", async ({ editor, sharedPage, basePage }) => {
		await editor.setMarkdown(CELLS_LOST, { skipAssertMarkdownValid: true });
		await basePage.waitForLoad();

		await sharedPage.getByRole("button", { name: "Open the markup" }).click();
		await basePage.waitForLoad();

		// The same window, and the gutter numbers the file rather than the buffer.
		await expect(sharedPage.locator("div.view-lines.monaco-mouse-cursor-text").last()).toBeVisible();
		await expect(sharedPage.locator(".line-numbers", { hasText: new RegExp(`^${FILE_LINE}$`) })).toBeVisible();
		// The cursor was put on it, not merely scrolled to it.
		await expect(sharedPage.locator(".selected-text")).toBeVisible();

		// The line above stays in view — near the top of a short file a reveal would clip the opening
		// tag. Polled, not measured once: `boundingBox` is the one read Playwright does not retry.
		const lineAbove = sharedPage.locator(".line-numbers", { hasText: new RegExp(`^${LINE_ABOVE}$`) });
		await expect(lineAbove).toBeVisible();

		await expect
			.poll(async () => {
				const editorBox = await sharedPage.locator(".monaco-editor").last().boundingBox();
				const aboveBox = await lineAbove.boundingBox();
				return editorBox && aboveBox ? aboveBox.y - editorBox.y : null;
			})
			.toBeGreaterThanOrEqual(0);
	});

	editorTest(
		"says nothing about the line when it cannot trust the number",
		async ({ editor, sharedPage, basePage }) => {
			await editor.setMarkdown(SHIFTED, { skipAssertMarkdownValid: true });
			await basePage.waitForLoad();

			await expect(sharedPage.getByText("This article's markup could not be read")).toBeVisible();
			await expect(sharedPage.getByText("Gramax could not make sense of this article's markup")).toBeVisible();
			// Neither a number nor a way in — there is no line to land on.
			await expect(sharedPage.getByText("Gramax could not make sense of the markup on line")).toBeHidden();
			await expect(sharedPage.getByRole("button", { name: "Open the markup" })).toBeHidden();
		},
	);
});
