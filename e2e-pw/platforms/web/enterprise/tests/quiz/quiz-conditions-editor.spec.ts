import { expect, type Page } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { toolsState, writeLocalCatalog } from "../../utils/toolsApp";

const CATALOG = "e2e-quiz-conditions";

const CITY = `<question id="city" type="one" required="true">
  Город

  <questionAnswer answerId="msk">
    Москва
  </questionAnswer>
  <questionAnswer answerId="kzn">
    Казань
  </questionAnswer>
</question>`;

const showIfAttr = (showIf?: string) => (showIf ? ` showIf="${showIf}"` : "");

const office = (showIf?: string) => `<question id="office" type="select" required="true"${showIfAttr(showIf)}>
  Офис

  <questionAnswer answerId="o1">
    Москва, Тверская 1
  </questionAnswer>
</question>`;

const toolbar = (page: Page) => page.getByTestId("article-inline-toolbar");

/** Questions exist in the editor only in a GES workspace with the quiz module, so the catalog goes into it. */
const openQuizArticle = async (page: Page, baseURL: string, body: string) => {
	// A full navigation during the first tools clone leaves a partial folder for the next app instance.
	// Wait for it before leaving Home; an unconfigured tools repository needs no preparation.
	await expect
		.poll(
			async () => {
				const state = await toolsState(page);
				return state.enabled ? state.status : "disabled";
			},
			{ timeout: GIT_CALL, message: "shared materials are ready before opening the quiz catalog" },
		)
		.toMatch(/^(ready|disabled)$/);
	await writeLocalCatalog(page, CATALOG, {
		".doc-root.yaml": "title: E2E quiz conditions\nsyntax: xml\n",
		"quiz.md": `---\ntitle: Quiz conditions\n---\n\n${body}\n`,
	});
	const catalogPage = new CatalogPage(page, baseURL);
	await gotoWhenReady(page, `${baseURL}/${CATALOG}/quiz`);
	await catalogPage.waitForLoad();
	const editor = new ArticleEditorPom(catalogPage);
	await expect(editor.editable.getByText("Офис", { exact: true })).toBeVisible();
	return editor;
};

test.use({ role: "workspaceOwner" });

test.describe("Question condition in the editor", () => {
	test("popover saves the condition and the summary describes it", async ({ sharedPage, baseURL }) => {
		const editor = await openQuizArticle(sharedPage, baseURL!, `${CITY}\n\n${office()}`);

		await editor.editable.getByText("Офис", { exact: true }).click();
		await toolbar(sharedPage).getByRole("button", { name: "Display condition", exact: true }).click();
		const popover = sharedPage.getByRole("dialog");
		await popover.getByRole("combobox").click();
		await sharedPage.getByRole("option", { name: "1. Город" }).click();
		await popover.getByRole("checkbox", { name: "Москва", exact: true }).click();
		await expect(editor.editable.getByText("Shown if «Город» — «Москва»", { exact: true })).toHaveCount(0);
		await popover.getByRole("button", { name: "Save", exact: true }).click();

		await expect(editor.editable.getByText("Shown if «Город» — «Москва»", { exact: true })).toBeVisible();
		await editor.assertMarkdownContains('required="true" showIf="msk">');
	});

	test("summary reports a condition whose answer was deleted", async ({ sharedPage, baseURL }) => {
		const editor = await openQuizArticle(sharedPage, baseURL!, `${CITY}\n\n${office("msk")}`);
		await expect(editor.editable.getByText("Shown if «Город» — «Москва»", { exact: true })).toBeVisible();

		const moscow = editor.editable.getByRole("group", { name: "Москва", exact: true });
		await moscow.evaluate((element) => element.scrollIntoView({ block: "center" }));
		await moscow.hover();
		await moscow.getByRole("button", { name: "Delete", exact: true }).click();

		await expect(editor.editable.getByText("Москва", { exact: true })).toHaveCount(0);
		await expect(
			editor.editable.getByText("The condition does not work: the source answer was deleted", { exact: true }),
		).toBeVisible();
		await expect(editor.editable.getByRole("button", { name: "Fix", exact: true })).toBeVisible();
	});

	test("an answer shows what it reveals and jumps to it without touching the document", async ({
		sharedPage,
		baseURL,
	}) => {
		const filler = Array.from({ length: 30 }, (_, i) => `Абзац ${i + 1}`).join("\n\n");
		const editor = await openQuizArticle(sharedPage, baseURL!, `${CITY}\n\n${filler}\n\n${office("msk")}`);
		const before = await editor.markdown();

		await expect(editor.editable.getByRole("button", { name: /^Shows / })).toHaveCount(1);

		await editor.editable.getByRole("button", { name: "Shows 1 item", exact: true }).click();
		await sharedPage.getByRole("button", { name: "Go to question: Question 2 · Офис", exact: true }).click();

		const officeCard = editor.editable.getByRole("group", { name: "Офис", exact: true });
		await expect(officeCard).toBeInViewport();
		await expect(editor.proseMirror).toBeFocused();

		await sharedPage.reload();
		await editor.assertMarkdown(before);
	});
});
