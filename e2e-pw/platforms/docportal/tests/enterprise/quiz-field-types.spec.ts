import { expect, type Locator, type Page, test } from "@playwright/test";
import { type DocportalServer, signIn, startDocportal } from "./docportalServer";
import { article, commitCatalog, GES_ROUND_TRIP, inQuizReport, READER_CATALOG } from "./quizCatalog";

const CATALOG = READER_CATALOG;

/** Users of the stand's test connector (scripts/enterprise/test-e2e/test-auth-users.json): the search really goes to GES. */
const EDITOR = { name: "Editor", email: "editor@test.com" };
const REVIEWER = { name: "Reviewer", email: "reviewer@test.com" };

const cityQuestion = (run: number) => `<question id="city" type="select" required="true">
  Город ${run}

  <questionAnswer answerId="msk">
    Москва
  </questionAnswer>
  <questionAnswer answerId="kzn">
    Казань
  </questionAnswer>
</question>`;

const AREAS = `<question id="areas" type="select" multiple="true">
  Направления

  <questionAnswer answerId="credit">
    Кредитование
  </questionAnswer>
  <questionAnswer answerId="compliance">
    Комплаенс
  </questionAnswer>
</question>`;

const VISIT = `<question id="visit" type="date">
  Дата визита

  <questionAnswer answerId="d">
  </questionAnswer>
</question>`;

const OWNER = `<question id="owner" type="user" required="true">
  Ответственный

  <questionAnswer answerId="u">
  </questionAnswer>
</question>`;

const MEMBERS = `<question id="members" type="user" multiple="true">
  Участники встречи

  <questionAnswer answerId="m">
  </questionAnswer>
</question>`;

const fields = (page: Page) => {
	const comboboxes = page.getByRole("combobox");
	return { city: comboboxes.nth(0), areas: comboboxes.nth(1), owner: comboboxes.nth(2), members: comboboxes.nth(3) };
};

const choose = async (page: Page, field: Locator, ...options: string[]) => {
	// A list closed a moment ago is still on the page while it fades out, and its options answer for this one's.
	await expect(page.getByRole("listbox")).toHaveCount(0);
	await field.click();
	for (const option of options) await page.getByRole("option", { name: option }).click();
	if (options.length > 1) await page.keyboard.press("Escape");
};

const today = () => new Date().toLocaleDateString("en-US");

test.use({ locale: "en-US" });

test.describe("Quiz list, date and employee questions on a DocPortal", () => {
	test.describe.configure({ mode: "serial" });
	test.setTimeout(180_000);

	let server: DocportalServer;
	let title: string;

	test.beforeAll(async () => {
		test.setTimeout(120_000);
		const run = Date.now();
		title = `Quiz field types ${run}`;
		server = await startDocportal(
			{
				[CATALOG]: {
					".doc-root.yaml": "title: E2E Quiz\nsyntax: xml\n",
					"quiz-field-types.md": article(title, cityQuestion(run), AREAS, VISIT, OWNER, MEMBERS),
					"quiz-employee.md": article("Quiz employee", OWNER),
				},
			},
			{},
			(root) => commitCatalog(root, CATALOG),
		);
	});

	test.afterAll(async () => {
		await server?.stop();
	});

	test("submits list, date and employee answers", async ({ page }) => {
		await signIn(page, server, `/${CATALOG}/quiz-field-types`, "READER");
		const { city, areas, owner, members } = fields(page);
		await expect(city).toBeEnabled({ timeout: GES_ROUND_TRIP });

		await choose(page, city, "Москва");
		await choose(page, areas, "Кредитование", "Комплаенс");
		await choose(page, owner, EDITOR.name);
		await choose(page, members, EDITOR.name, REVIEWER.name);

		await expect(city).toContainText("Москва");
		await expect(areas).toContainText("Кредитование");
		await expect(areas).toContainText("Комплаенс");
		await expect(page.getByRole("button", { name: today() })).toBeVisible();
		await expect(owner).toContainText(EDITOR.name);
		await expect(members).toContainText(EDITOR.name);
		await expect(members).toContainText(REVIEWER.name);

		const submitted = page.waitForResponse(
			(res) => res.url().includes("/api/enterprise/quiz/answers/get") && res.request().method() === "POST",
			{ timeout: GES_ROUND_TRIP },
		);
		await page.getByRole("button", { name: "Send answers" }).click();
		expect((await submitted).ok()).toBe(true);
	});

	test("replaces the employee in a question without multiple", async ({ page }) => {
		await signIn(page, server, `/${CATALOG}/quiz-employee`, "READER");
		const owner = page.getByRole("combobox").first();
		await expect(owner).toBeEnabled({ timeout: GES_ROUND_TRIP });

		await choose(page, owner, EDITOR.name);
		await expect(owner).toContainText(EDITOR.name);
		await choose(page, owner, REVIEWER.name);

		await expect(owner).toContainText(REVIEWER.name);
		await expect(owner).not.toContainText(EDITOR.name);
	});

	test("shows the answers in the admin report", async ({ browser }) => {
		await inQuizReport(browser, title, async (attempt) => {
			await expect(attempt.getByText("Москва", { exact: true })).toBeVisible();
			await expect(attempt.getByText("Казань", { exact: true })).toHaveCount(0);
			await expect(attempt.getByText("Кредитование", { exact: true })).toBeVisible();
			await expect(attempt.getByText("Комплаенс", { exact: true })).toBeVisible();
			const visit = new Date().toLocaleDateString("en", { day: "2-digit", month: "2-digit", year: "numeric" });
			await expect(attempt.getByText(visit, { exact: true })).toBeVisible();
			// The report draws an employee as a name over an e-mail. The editor is the owner and one of the members.
			await expect(attempt.getByText(EDITOR.name, { exact: true })).toHaveCount(2);
			await expect(attempt.getByText(EDITOR.email, { exact: true })).toHaveCount(2);
			await expect(attempt.getByText(REVIEWER.name, { exact: true })).toHaveCount(1);
			await expect(attempt.getByText(REVIEWER.email, { exact: true })).toHaveCount(1);
		});
	});
});
