import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const hiddenWord = "kumquat";
const filler = Array.from({ length: 40 }, (_, i) => `Filler paragraph number ${i + 1}.`).join("\n\n");

catalogTest.use({
	startUrl: "/search-note-catalog/alpha",
	files: {
		"search-note-catalog": {
			"doc-root.yml": "title: Search Note Catalog\n",
			"alpha.md": "---\ntitle: Alpha\norder: 1\n---\n\nAlpha body text.",
			"beta.md": `---\ntitle: Beta\norder: 2\n---\n\n${filler}\n\n<note title="Details" collapsed="true">\n\nThe ${hiddenWord} lives in this note.\n\n</note>\n`,
			"gamma.md": `---\ntitle: Gamma\norder: 3\n---\n\n${filler}\n\nThe pomelo lives in a plain paragraph.\n`,
		},
	},
});

catalogTest.describe("Catalog search into a collapsed note", () => {
	catalogTest("opening the result expands the note and shows the match", async ({ catalogPage, sharedPage }) => {
		const search = catalogPage.search();
		await search.open();
		await search.query(hiddenWord);
		await search.openResult(search.fragmentResult(hiddenWord));

		await expect(sharedPage).toHaveURL(/\/search-note-catalog\/beta\?/);

		const match = sharedPage.getByText(`The ${hiddenWord} lives in this note.`);
		await expect(match).toBeVisible();
		await expect(match).toBeInViewport();
	});

	catalogTest("opening a result below the fold scrolls to the match", async ({ catalogPage, sharedPage }) => {
		const search = catalogPage.search();
		await search.open();
		await search.query("pomelo");
		await search.openResult(search.fragmentResult("pomelo"));

		await expect(sharedPage.getByText("The pomelo lives in a plain paragraph.")).toBeInViewport();
	});
});
