import { expect } from "@playwright/test";
import { dropFocus } from "@utils/snapshot";
import { md } from "@utils/utils";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";

// The picture's proportions set the width of its box: a desktop screenshot takes the whole column, a portrait
// phone screenshot gets about 300px, narrower than the error block would be on its own.
const ARTICLES: Record<string, { place: string; markdown: string }> = {
	"wide-in-paragraph": {
		place: "a desktop screenshot in a paragraph",
		markdown: md`
			---
			title: Publishing a catalog
			---

			Open the catalog settings and go to the Publishing tab.

			![](./publishing-tab.png){width=1280px height=800px}

			Choose the portal and press Publish. The catalog appears there within a minute.
		`,
	},
	"narrow-in-list-item": {
		place: "a phone screenshot in a list item",
		markdown: md`
			---
			title: Reading on a phone
			---

			1. Open the portal on a phone and choose the catalog.

			   ![](./phone-reader.png){width=1080px height=1920px}

			2. Swipe left to open the table of contents.
		`,
	},
};

catalogTest.use({
	files: {
		editor: {
			...Object.fromEntries(Object.entries(ARTICLES).map(([name, { markdown }]) => [`${name}.md`, markdown])),
			"doc-root.yml": "syntax: xml\n",
		},
	},
});

catalogTest.describe("Broken image", () => {
	for (const [name, { place }] of Object.entries(ARTICLES)) {
		catalogTest(
			`keeps its error block within the image box, for ${place}`,
			async ({ basePage, catalogPage, sharedPage }) => {
				await basePage.navigate(`/-/-/-/-/editor/${name}`);
				await expect(sharedPage.getByTestId("image").getByRole("alert")).toBeVisible();

				// The title beside the icon and the block within the image box are what the picture holds.
				await sharedPage.mouse.move(0, 0);
				await dropFocus(sharedPage);
				await expect(new ArticleEditorPom(catalogPage).body).toHaveScreenshot(`broken-image-${name}.png`);
			},
		);
	}
});
