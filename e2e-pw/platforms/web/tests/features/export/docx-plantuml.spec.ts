import { catalogTest } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";
import { exportArticleToDocx } from "@web/utils/docxExport";
import { expect } from "playwright/test";

catalogTest.use({
	startUrl: "/docx-plantuml/diagram",
	answeredServices: ["plantuml"],
	files: {
		"docx-plantuml": {
			".doc-root.yml": "title: DOCX PlantUML\n",
			"diagram.md": '---\ntitle: "Diagram"\n---\n\n```plant-uml\n@startuml\nAlice -> Bob\n@enduml\n```\n',
		} satisfies FileTree,
	},
});

catalogTest.describe("DOCX export of a PlantUML diagram", () => {
	catalogTest("puts the rendered diagram into the document", async ({ sharedPage }) => {
		const docx = await exportArticleToDocx(sharedPage);
		const documentXml = await docx.file("word/document.xml").async("string");

		expect(documentXml, "the diagram is an image").toContain("<w:drawing>");
		expect(documentXml, "no render error in place of the diagram").not.toContain('w:val="Error"');
	});
});
