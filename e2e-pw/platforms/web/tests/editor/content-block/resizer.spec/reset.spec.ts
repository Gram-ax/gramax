import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";
import { resizerTest } from "@web/tests/editor/content-block/resizer.spec/resizer.fixture";

const IMAGE_BYTES: number[] = Array.from(readFileSync(fileURLToPath(new URL("../data/img.png", import.meta.url))));

resizerTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"img.png": IMAGE_BYTES,
			"doc-root.yml": "syntax: xml\n",
		},
	},
	firstEnter: false,
});

const widthOf = async (element: { boundingBox: () => Promise<{ width: number } | null> }) =>
	(await element.boundingBox())?.width;

resizerTest.describe("Resizer — reset", () => {
	resizerTest("a double click on the handle resets the size of an image", async ({ editor, sharedPage, resizer }) => {
		await editor.setMarkdown('<image src="./img.png" width="50px" height="50px" scale="200px"/>');

		const picture = sharedPage.getByTestId("image").getByRole("img");
		await expect(picture).toBeVisible();
		await expect.poll(() => widthOf(picture)).toBeCloseTo(200, 0);
		await picture.click();
		await expect(resizer).toHaveAttribute("aria-hidden", "false");

		await resizer.dblclick();
		await editor.forceSave();

		// Back at the picture's own 50px.
		await expect.poll(() => widthOf(picture)).toBeCloseTo(50, 0);
		expect(await editor.markdown()).not.toContain("scale");
	});

	resizerTest(
		"a double click on the handle resets the size of a diagram",
		async ({ editor, sharedPage, resizer }) => {
			await editor.setMarkdown("```mermaid {scale=300px}\nflowchart TD\n    A[Начало] --> B[Конец]\n```");

			const svg = sharedPage.getByRole("img").filter({ hasText: "Начало" });
			await expect(svg).toBeVisible();
			await expect.poll(() => widthOf(svg)).toBeCloseTo(300, 0);
			await svg.click();
			await expect(resizer).toHaveAttribute("aria-hidden", "false");

			await resizer.dblclick();
			await editor.forceSave();

			// Back at the width it is drawn at, its own.
			const own = await svg.evaluate((element: SVGSVGElement) => element.viewBox.baseVal.width);
			await expect.poll(() => widthOf(svg)).toBeCloseTo(own, 0);
			expect(await editor.markdown()).not.toContain("scale");
		},
	);
});
