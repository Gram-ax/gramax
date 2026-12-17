import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

// A rename changes the open article's address without re-reading the page, so everything the app
// remembers about that address has to arrive in the response. The language switch builds the
// translation's address from `logicPath`: leave that stale and the link points at the old slug.

editorTest.use({
	startUrl: "/-/-/-/-/ml-rename/untitled",
	firstEnter: false,
	files: {
		"ml-rename": {
			"doc-root.yml": "title: ML Rename\nlanguage: ru\nsupportedLanguages:\n  - ru\n  - en\n",
			// placeholder: only a freshly created article is renamed by its title; no `en/untitled.md`
			"untitled.md": "",
			en: {
				"_index.md": "",
			},
		},
	},
});

// The article has no English file yet: the translation is created on the rename, already under the new name.
// Regression test for preserving the URL on article rename across languages.
editorTest(
	"switching the language after a rename follows the new file name",
	async ({ editor, basePage, sharedPage }) => {
		expect(basePage.url).toContain("untitled");

		await editor.type("Fresh Article");
		await editor.press("End ArrowDown");

		await expect(sharedPage).toHaveURL(/fresh-article/);
		await basePage.waitForLoad();

		await sharedPage.getByRole("button", { name: "Русский", exact: true }).click();
		await sharedPage.getByTestId("dropdown-content").getByText("English").click();
		await basePage.waitForLoad();

		expect(sharedPage.url()).toContain("/en/fresh-article");
		expect(sharedPage.url()).not.toContain("untitled");
	},
);
