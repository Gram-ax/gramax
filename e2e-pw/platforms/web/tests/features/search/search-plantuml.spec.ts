import { CATALOG_REINDEX } from "@utils/budgets";
import { editorTest } from "@web/fixtures/editor.fixture";
import { expect } from "playwright/test";

const DIAGRAM_WORD = "Wombat";

editorTest.describe("Catalog search over PlantUML diagrams", () => {
	editorTest("finds a word drawn by the diagram renderer", async ({ catalogPage, editor, sharedPage }) => {
		await sharedPage.route("**/convert/plantuml", (route) =>
			route.fulfill({
				contentType: "image/svg+xml",
				body: `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><text>${DIAGRAM_WORD}</text></svg>`,
			}),
		);
		await editor.setMarkdown("```plant-uml\n@startuml\nAlice -> Bob\n@enduml\n```\n");
		await expect(sharedPage.getByTestId("save-status")).toHaveAttribute("data-state", "saved");

		const search = catalogPage.search();
		await search.open();
		await search.query(DIAGRAM_WORD);

		await expect(search.modal.getByText(DIAGRAM_WORD).first()).toBeVisible({ timeout: CATALOG_REINDEX });
	});
});
