import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../git/catalog-setup";
import { prepareStashCatalog } from "../git/stash/stash-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const TEMPLATE = ".gramax/templates/report.md";
const TITLE = "Report";
const template = (body: string) => `---\ntitle: ${TITLE}\n---\n\n${body}\n`;

let catalogName: string;
let project: GitlabProject;

const openCatalog = async (catalogPage: CatalogPage) => {
	await catalogPage.goto(remoteCatalogUrl(catalogName));
	await catalogPage.waitForLoad();
};

test.describe("an article a provider keeps, opened from the publish panel", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		catalogName = nextTempRepoName(testInfo.workerIndex);
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });
		await commitToRemote(
			project.id,
			[{ action: "create", content: template("The release ships in autumn."), filePath: TEMPLATE }],
			"e2e: seed a template",
		);
		await openCatalog(catalogPage);
		await catalogPage.git().sync();
	});

	test("shows its changes and stays open when the panel closes", async ({ catalogPage, sharedPage }) => {
		await openCatalog(catalogPage);
		await sharedPage.getByTestId("article-templates").click();
		await sharedPage.getByRole("menuitem", { name: "Manage templates" }).click();
		await sharedPage.getByRole("dialog", { name: "Templates" }).getByText(TITLE).click();
		const editor = sharedPage.getByRole("region", { name: TITLE });
		await editor.getByText("The release ships in autumn.").click();
		await sharedPage.keyboard.press("End");
		await sharedPage.keyboard.type(" Friday", { delay: 25 });
		await expect(sharedPage.getByTestId("save-status")).toHaveAttribute("data-state", "saved", {
			timeout: GIT_CALL,
		});

		const git = catalogPage.git();
		await git.openPublish();
		const row = git.publishTab.getByText(TITLE, { exact: true });
		await expect(row).toBeVisible({ timeout: GIT_CALL });
		await row.click();

		await expect(editor.getByRole("insertion")).toHaveText("Friday", { timeout: GIT_CALL });
		// The title is compared too: an extra copy of it in the published side reads as a deleted paragraph.
		await expect(editor.getByRole("deletion")).toHaveCount(0);

		await git.closePublish();
		await expect(editor).toBeVisible();
		await expect(editor.getByText("The release ships in autumn. Friday")).toBeVisible();
		await expect(editor.getByRole("insertion")).toHaveCount(0);
	});
});
