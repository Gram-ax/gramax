import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.describe("Diagrams", () => {
	editorTest.use({ answeredServices: ["plantuml"] });

	editorTest("mermaid", async ({ editor, basePage, sharedPage }) => {
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: "Mermaid" }).click();

		const diagram = sharedPage.locator('[data-qa="qa-diagram-data"]');

		await expect(diagram).toBeVisible();
		await expect(basePage.modal).not.toBeVisible();

		// Вставка сохраняется асинхронно; ждём индикатор, а не общую тишину.
		await expect(sharedPage.getByTestId("save-status")).toHaveAttribute("data-state", "saved");

		await sharedPage.goBack();
		await sharedPage.goForward();

		await expect(diagram).toBeVisible();
		await expect(basePage.modal).not.toBeVisible();
	});

	editorTest("clear mermaid content doesn't throw error", async ({ editor, basePage, sharedPage }) => {
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: "PlantUML" }).click();

		const diagram = sharedPage.locator('[data-qa="qa-diagram-data"]');

		await expect(diagram).toBeVisible();
		await expect(basePage.modal).not.toBeVisible();

		const mermaidEditor = sharedPage.locator(".node-diagrams");
		await expect(mermaidEditor).toBeVisible();
		await mermaidEditor.click({ position: { x: 5, y: 5 } });

		const mermaidActions = sharedPage.locator('[role="article-inline-toolbar"]');
		await expect(mermaidActions).toBeVisible();

		const pencilIcon = mermaidActions.getByTestId("edit-diagram");
		await expect(pencilIcon).toBeVisible();
		await pencilIcon.click();

		await expect(basePage.modal).toBeVisible();

		const monacoEditor = basePage.modal.getByRole("code");
		await expect(monacoEditor).toBeVisible();

		const monacoTextarea = basePage.modal.locator(".inputarea.monaco-mouse-cursor-text");
		await monacoEditor.click();
		await monacoTextarea.press("ControlOrMeta+A");
		await monacoTextarea.press("Backspace");

		await expect(monacoEditor).toBeVisible();
	});
});
