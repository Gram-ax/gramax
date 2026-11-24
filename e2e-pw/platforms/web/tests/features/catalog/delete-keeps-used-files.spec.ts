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

catalogTest.use({ startUrl: "/used-files", files: files() });

catalogTest(
	"deleting a section moves its file to the article that uses it and says so",
	async ({ catalogPage, sharedPage, basePage }) => {
		await catalogPage.deleteNavItem("Owner");

		await expect(sharedPage.getByText(/pic\.svg.*«User»/)).toBeVisible();
		await expect(() => basePage.assertFileTree(sharedPage, { "used-files": { "pic.svg": PICTURE_SVG } })).toPass();
	},
);
