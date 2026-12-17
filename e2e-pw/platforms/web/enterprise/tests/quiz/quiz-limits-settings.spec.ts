import { expect, type Page } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import CatalogPage from "@web/pom/catalog.page";
import { randomUUID } from "crypto";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { writeLocalCatalog } from "../../utils/toolsApp";

const settings = (page: Page) => page.getByRole("button", { name: "Test and survey settings", exact: true });
const time = (page: Page) => page.getByRole("spinbutton", { name: "Time limit", exact: true });
const attempts = (page: Page) => page.getByRole("spinbutton", { name: "Attempts", exact: true });
const save = async (page: Page) => {
	await page.getByRole("button", { name: "Save", exact: true }).click();
	await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
};

test.use({ role: "workspaceOwner" });
test.describe("Quiz limit settings", () => {
	test("persists limits and clears them when switching to survey and disabling retake", async ({
		sharedPage: page,
		baseURL,
	}) => {
		await page.setViewportSize({ width: 1600, height: 1000 });
		const catalog = `quiz-limits-${randomUUID()}`;
		await writeLocalCatalog(page, catalog, {
			".doc-root.yaml": "title: E2E quiz limits\nsyntax: xml\n",
			"quiz.md": `---\ntitle: Quiz limits\nquiz:\n  canRetake: true\n---\n\n<question id="q" type="one">\n  Question ${catalog}\n\n  <questionAnswer answerId="a" correct="true">\n    Answer\n  </questionAnswer>\n</question>\n`,
		});
		const catalogPage = new CatalogPage(page, baseURL!);
		await gotoWhenReady(page, `${baseURL}/${catalog}/quiz`);
		await expect(settings(page)).toBeVisible();
		await settings(page).click();
		await time(page).fill("1");
		await attempts(page).fill("2");
		await save(page);
		await settings(page).click();
		await expect(time(page)).toHaveValue("1");
		await expect(attempts(page)).toHaveValue("2");
		let markdown = await catalogPage.readFile(`${catalog}/quiz.md`);
		expect(markdown).toContain("timeLimit: 1");
		expect(markdown).toContain("maxAttempts: 2");
		await time(page).fill("0");
		await expect(time(page)).toHaveAttribute("aria-invalid", "true");
		await page.getByRole("radio", { name: /^Survey/ }).click();
		await page.getByRole("switch", { name: /^Allow refilling/ }).click();
		await expect(time(page)).toHaveCount(0);
		await expect(attempts(page)).toHaveCount(0);
		await save(page);
		markdown = await catalogPage.readFile(`${catalog}/quiz.md`);
		expect(markdown).toContain("mode: survey");
		expect(markdown).not.toContain("timeLimit:");
		expect(markdown).not.toContain("maxAttempts:");
		await settings(page).click();
		await page.getByRole("radio", { name: /^Test/ }).click();
		await expect(time(page)).toHaveValue("");
		await page.getByRole("switch", { name: /User can retake/ }).click();
		await expect(attempts(page)).toHaveValue("");
		await save(page);
	});
});
