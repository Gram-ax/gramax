import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const mermaid = (...lines: string[]) => ["```mermaid", ...lines, "```"].join("\n");

// Mermaid's own picture of a flowchart: what a reader gets back by turning the Gramax diagrams off.
editorTest.use({ experimentalFeatures: ["native-diagrams"] });

editorTest.describe("Mermaid flowchart labels", () => {
	editorTest("mermaid node labels fit their boxes in the article", async ({ editor }) => {
		await editor.setMarkdown(
			mermaid(
				"flowchart LR",
				"  A[renderSalt: текст → HTML, синхронно] --> B[чтение, SSR портала, печать, HTML-экспорт]",
				"  A --> C[редактор: узел и окно правки]",
			),
		);

		await expect(editor.body.getByText("редактор: узел и окно правки", { exact: true })).toBeVisible();

		// The boxes are mermaid's foreignObjects: no role of their own, so they are read from the article.
		const overflow = await editor.body.evaluate((body) =>
			[...body.querySelectorAll('.diagram-image svg foreignObject:not([height="0"])')].map(
				(box) => (box.firstElementChild as HTMLElement).scrollHeight - Number(box.getAttribute("height")),
			),
		);
		expect(overflow.length).toBeGreaterThan(0);
		for (const extra of overflow) expect(extra).toBeLessThanOrEqual(0);
	});
});
