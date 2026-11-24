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
			// placeholder: only a freshly created article is renamed by its title
			"untitled.md": "",
			en: {
				"_index.md": "",
			},
		},
	},
});

// A title rename in a multilingual catalog never carries the address to the new name: the file becomes
// `fresh-article.md` while the url stays `…/untitled`. Skipped until that is fixed; the fix takes the fixme off.
// https://app.gram.ax/gitlab.ics-it.ru/dr/gramax-board/master/-/uncategorized/multilingual-rename-url
editorTest.fixme(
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
