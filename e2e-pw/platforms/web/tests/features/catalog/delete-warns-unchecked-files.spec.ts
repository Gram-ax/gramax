import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const PICTURE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40"/></svg>`;

const files = (extra: Record<string, string> = {}) => ({
	"used-files": {
		"doc-root.yml": "title: Used Files\n",
		"_index.md": "---\ntitle: Root Article\n---\n\nroot",
		"user.md": "---\ntitle: User\norder: 2\n---\n\n![](./owner/pic.svg)\n",
		owner: {
			"_index.md": "---\ntitle: Owner\norder: 1\n---\n\n![](./pic.svg)\n",
			"pic.svg": PICTURE_SVG,
		},
		...extra,
	},
});

catalogTest.use({
	startUrl: "/used-files",
	// Abbreviation markdown yields an unsupported token: the parser throws, as on a broken article.
	files: files({ "broken.md": "*[HTML]: Hyper Text Markup Language\n\nHTML and pic.svg\n" }),
});

catalogTest(
	"deleting a section warns that its files stay when an article naming them is broken",
	async ({ catalogPage, sharedPage }) => {
		const actions = await catalogPage.getArticleActions("Owner");
		await actions.open();
		await (await actions.findItemByTitle("Delete")).click();

		const dialog = sharedPage.getByRole("alertdialog");
		await expect(dialog.getByText(/Couldn't check whether other articles use|Не удалось проверить/)).toBeVisible();
	},
);
