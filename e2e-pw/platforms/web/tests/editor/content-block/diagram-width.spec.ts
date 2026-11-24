import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const mermaid = (...lines: string[]) => ["```mermaid", ...lines, "```"].join("\n");

editorTest.describe("Diagram width", () => {
	editorTest("a wide mermaid diagram without a saved width fills the column", async ({ editor }) => {
		await editor.setMarkdown(
			mermaid(
				"graph LR",
				"  A[Публикация] --> B[Резервная копия] --> C[Обработчик] --> D[Первый выход]",
				"  D --> E[Второй выход] --> F[Третий выход] --> G[Архив] --> H[Отчет]",
			),
		);

		const svg = editor.body.getByRole("img").filter({ hasText: "Публикация" });
		await expect(svg).toBeVisible();

		const column = await editor.body.boundingBox();
		const drawn = await svg.boundingBox();
		expect(drawn?.width).toBeGreaterThan((column?.width ?? 0) * 0.9);
	});

	editorTest("a floated mermaid diagram keeps its own width", async ({ editor }) => {
		await editor.setMarkdown(
			[
				"```mermaid {float=right}",
				"graph LR",
				"  A[Публикация] --> B[Резервная копия] --> C[Обработчик]",
				"```",
				"",
				"Текст обтекает диаграмму справа.",
			].join("\n"),
		);

		const svg = editor.body.getByRole("img").filter({ hasText: "Публикация" });
		await expect(svg).toBeVisible();

		const natural = await svg.evaluate((s) => (s as SVGSVGElement).viewBox.baseVal.width);
		const drawn = await svg.boundingBox();
		expect(natural).toBeGreaterThan(350);
		expect(drawn?.width).toBeCloseTo(natural, 0);
	});
});
