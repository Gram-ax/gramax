import { expect } from "@playwright/test";
import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { changeBars, diffPanel } from "@web/utils/diffSeam";
import { hookCatalogPage } from "@web/utils/hookPages";
import { prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const article = (title: string, body: string) => `---\ntitle: ${title}\n---\n\n${body}`;
const body = (last: string) => `См. [другую статью](./other.md).\n\nСхема в [файле](./scheme.html).\n\n${last}\n`;

let catalogName: string;

test.describe("unchanged links in the diff", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: {
				[catalogName]: {
					".doc-root.yaml": `title: ${catalogName}\n`,
					"links.md": article("Links", body("Абзац до правки.")),
					"other.md": article("Other", "Другая статья.\n"),
					"scheme.html": "<html><body>scheme</body></html>",
				},
			},
		});
		await catalogPage.git().closePublish();
		await catalogPage.createFileTree(sharedPage, {
			[catalogName]: { "links.md": article("Links", body("Абзац после правки.")) },
		});
	});

	test("marks only the edited paragraph", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(180_000);
		await catalogPage.goto(`${remoteCatalogUrl(catalogName, "links")}?diff=1&oldScope=HEAD`);
		await catalogPage.waitForLoad();
		await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });
		// Inline highlights are decoration spans with no role: the class is the mark itself.
		await expect(sharedPage.locator(".diff-inline-inserted, .diff-inline-replaced").first()).toBeVisible({
			timeout: 30_000,
		});

		await expect(changeBars(sharedPage)).toHaveCount(1);
		await expect(sharedPage.getByTitle(/^Link address changed/)).toHaveCount(0);
	});

	test("markdown diff compares the body without the frontmatter", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(180_000);
		await catalogPage.goto(`${remoteCatalogUrl(catalogName, "links")}?diff=1&oldScope=HEAD&mode=markdown`);
		await catalogPage.waitForLoad();
		// Monaco's panes expose no roles of their own.
		const diff = sharedPage.locator(".monaco-diff-editor");
		await expect(diff).toContainText("Абзац после правки.", { timeout: 60_000 });
		await expect(diff).not.toContainText("title: Links");
	});
});
