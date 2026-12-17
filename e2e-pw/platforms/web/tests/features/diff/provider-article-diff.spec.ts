import { expect } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { GIT_CALL } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { deletedMarkers, toggleMarker } from "@web/utils/diffSeam";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../git/catalog-setup";
import { prepareStashCatalog } from "../git/stash/stash-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const TEMPLATE = ".gramax/templates/report.md";
const TITLE = "Report";
const FRAGMENT = ".gramax/fragments/dimensions.md";
const FRAGMENT_TITLE = "Dimensions";
const DRAFT_FRAGMENT = ".gramax/fragments/draft-drawing.md";
const DRAFT_FRAGMENT_TITLE = "Draft drawing";
const DIAGRAM = "files/scheme.drawio.svg";
const DIAGRAM_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#dfe8ff"/><text x="10" y="35" font-size="14">scheme</text></svg>';

const docWithTitle = (title: string, body: string) => `---\ntitle: ${title}\n---\n\n${body}\n`;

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
			[
				{ action: "create", content: docWithTitle(TITLE, "The release ships in autumn."), filePath: TEMPLATE },
				{ action: "create", content: DIAGRAM_SVG, filePath: DIAGRAM },
				{
					action: "create",
					content: docWithTitle(
						FRAGMENT_TITLE,
						'<drawio path="./../../files/scheme.drawio.svg" />\n\nFirst line\n\nSecond line',
					),
					filePath: FRAGMENT,
				},
			],
			"e2e: seed template and fragment",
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

	test("renders a deleted drawio from HEAD, keeps new fragments unhighlighted, and locks title on move", async ({
		catalogPage,
		sharedPage,
	}) => {
		await openCatalog(catalogPage);
		await evaluateOnApp(
			sharedPage,
			async ({ catalog, fragmentPath, fragmentContent, diagramPath, draftPath, draftContent }) => {
				const fp = (await window.app!).wm.current().getFileProvider();
				await fp.write(window.debug.intoPath(`${catalog}/${fragmentPath}`), fragmentContent);
				const diagram = window.debug.intoPath(`${catalog}/${diagramPath}`);
				if (await fp.exists(diagram)) await fp.delete(diagram);
				await fp.write(window.debug.intoPath(`${catalog}/${draftPath}`), draftContent);
			},
			{
				catalog: catalogName,
				fragmentPath: FRAGMENT,
				fragmentContent: docWithTitle(FRAGMENT_TITLE, "First line\n\nSecond line"),
				diagramPath: DIAGRAM,
				draftPath: DRAFT_FRAGMENT,
				draftContent: docWithTitle(DRAFT_FRAGMENT_TITLE, "Brand new drawing text"),
			},
		);
		await openCatalog(catalogPage);

		const git = catalogPage.git();
		await git.openPublish();
		const fragmentRow = git.publishTab.getByText(FRAGMENT_TITLE, { exact: true });
		await expect(fragmentRow).toBeVisible({ timeout: GIT_CALL });
		await fragmentRow.click();

		const fragmentEditor = sharedPage.getByRole("region", { name: FRAGMENT_TITLE });
		await expect(fragmentEditor).toBeVisible({ timeout: GIT_CALL });

		const marker = deletedMarkers(sharedPage, { expanded: false }).first();
		await expect(marker).toBeAttached({ timeout: GIT_CALL });
		await toggleMarker(marker);

		const deletedDrawio = fragmentEditor.getByTestId("drawio").first();
		await expect(deletedDrawio).toBeVisible({ timeout: GIT_CALL });
		await expect(deletedDrawio.getByRole("alert")).toHaveCount(0);
		const img = deletedDrawio.getByRole("img").first();
		await expect(img).toBeVisible({ timeout: GIT_CALL });
		await expect
			.poll(() =>
				img.evaluate((node) => {
					if (node instanceof HTMLImageElement) return node.complete && node.naturalWidth > 0;
					const svg = node.shadowRoot?.querySelector("svg") ?? node.querySelector("svg");
					const rect = svg?.getBoundingClientRect();
					return Boolean(rect && rect.width > 0 && rect.height > 0);
				}),
			)
			.toBe(true);

		await deletedDrawio.click();
		await expect(fragmentEditor.getByRole("paragraph")).toHaveCount(3);

		await fragmentEditor.getByText("First line").click({ position: { x: 20, y: 8 } });
		await expect
			.poll(() => sharedPage.evaluate(() => window.getSelection()?.anchorNode?.textContent))
			.toBe("First line");
		await sharedPage.keyboard.press("ControlOrMeta+ArrowUp");
		await expect(fragmentEditor.getByRole("paragraph").nth(0)).toHaveText(FRAGMENT_TITLE);
		await expect(fragmentEditor.getByRole("paragraph").nth(1)).toHaveText("First line");

		await sharedPage.keyboard.press("ControlOrMeta+ArrowDown");
		await expect
			.poll(() =>
				fragmentEditor.evaluate((node) => {
					const text = node.textContent ?? "";
					return text.indexOf("Second line") < text.indexOf("First line");
				}),
			)
			.toBe(true);

		const draftRow = git.publishTab.getByText(DRAFT_FRAGMENT_TITLE, { exact: true });
		await expect(draftRow).toBeVisible({ timeout: GIT_CALL });
		await draftRow.click();

		const draftEditor = sharedPage.getByRole("region", { name: DRAFT_FRAGMENT_TITLE });
		await expect(draftEditor).toBeVisible({ timeout: GIT_CALL });
		await expect(draftEditor.getByText("Brand new drawing text")).toBeVisible({ timeout: GIT_CALL });
		await expect(draftEditor.getByRole("img", { name: /^(Added|Modified)$/ })).toHaveCount(0);
		await expect(draftEditor.getByRole("insertion")).toHaveCount(0);
		await expect(draftEditor.getByRole("deletion")).toHaveCount(0);
	});
});
