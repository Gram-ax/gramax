import { expect, type Page, test } from "@playwright/test";
import { type DocportalServer, signIn, startDocportal } from "./docportalServer";
import { article, commitCatalog, GES_ROUND_TRIP, inQuizReport, READER_CATALOG } from "./quizCatalog";

const CATALOG = READER_CATALOG;

const cityQuestion = (run: number) => `<question id="city" type="one" required="true">
  Город ${run}

  <questionAnswer answerId="msk">
    Москва
  </questionAnswer>
  <questionAnswer answerId="kzn">
    Казань
  </questionAnswer>
</question>`;

const OFFICE = `<question id="office" type="select" required="true">
  Офис

  <questionAnswer answerId="o1" showIf="msk">
    Москва, Тверская 1
  </questionAnswer>
  <questionAnswer answerId="o2" showIf="msk">
    Москва, Арбат 5
  </questionAnswer>
  <questionAnswer answerId="o3" showIf="kzn">
    Казань, Баумана 10
  </questionAnswer>
</question>`;

const WHY = `<question id="why" type="text" required="true" showIf="kzn">
  Почему Казань?

  <questionAnswer answerId="w">
  </questionAnswer>
</question>`;

const openQuiz = async (page: Page, server: DocportalServer) => {
	await signIn(page, server, `/${CATALOG}/quiz-conditions`, "READER");
	await expect(page.getByRole("button", { name: "Send answers" })).toBeVisible({ timeout: GES_ROUND_TRIP });
};

const chooseCity = (page: Page, city: string) => page.getByText(city, { exact: true }).click();

const office = (page: Page) => page.getByRole("combobox");
const why = (page: Page) => page.getByPlaceholder("Write the answer");

const expectOfficeOptions = async (page: Page, options: string[]) => {
	await office(page).click();
	await expect(page.getByRole("option")).toHaveText(options);
	await page.keyboard.press("Escape");
};

const chooseOffice = async (page: Page, option: string) => {
	await office(page).click();
	await page.getByRole("option", { name: option }).click();
	await expect(office(page)).toContainText(option);
};

test.use({ locale: "en-US" });

test.describe("Quiz conditions on a DocPortal", () => {
	test.describe.configure({ mode: "serial" });
	test.setTimeout(180_000);

	let server: DocportalServer;
	let title: string;

	test.beforeAll(async () => {
		test.setTimeout(120_000);
		const run = Date.now();
		title = `Quiz conditions ${run}`;
		server = await startDocportal(
			{
				[CATALOG]: {
					".doc-root.yaml": "title: E2E Quiz Conditions\nsyntax: xml\n",
					"quiz-conditions.md": article(title, cityQuestion(run), OFFICE, WHY),
				},
			},
			{},
			(root) => commitCatalog(root, CATALOG),
		);
	});

	test.afterAll(async () => {
		await server?.stop();
	});

	test("blocks a question until its parent is answered and hides a question whose condition is unmet", async ({
		page,
	}) => {
		await openQuiz(page, server);

		await expect(page.getByText("Москва", { exact: true })).toBeVisible();
		await expect(office(page)).toHaveCount(0);
		await expect(page.getByText("Почему Казань?", { exact: true })).toHaveCount(0);
		await expect(why(page)).toHaveCount(0);
	});

	test("offers only the options of the chosen parent answer", async ({ page }) => {
		await openQuiz(page, server);

		await chooseCity(page, "Москва");

		await expectOfficeOptions(page, ["Москва, Тверская 1", "Москва, Арбат 5"]);
	});

	test("resets the dependent answer when the parent answer changes", async ({ page }) => {
		await openQuiz(page, server);
		await chooseCity(page, "Москва");
		await chooseOffice(page, "Москва, Арбат 5");

		await chooseCity(page, "Казань");

		await expect(office(page)).toContainText("Choose an option");
		await expect(office(page)).not.toContainText("Москва, Арбат 5");
		await expectOfficeOptions(page, ["Казань, Баумана 10"]);
		await expect(why(page)).toBeVisible();
	});

	test("submits without the hidden required question", async ({ page }) => {
		await openQuiz(page, server);
		await chooseCity(page, "Москва");
		await chooseOffice(page, "Москва, Тверская 1");
		await expect(why(page)).toHaveCount(0);

		const submitted = page.waitForResponse(
			(res) => res.url().includes("/api/enterprise/quiz/answers/get") && res.request().method() === "POST",
			{ timeout: GES_ROUND_TRIP },
		);
		await page.getByRole("button", { name: "Send answers" }).click();
		expect((await submitted).ok()).toBe(true);
	});

	test("marks the hidden question as not shown in the admin report", async ({ browser }) => {
		await inQuizReport(browser, title, async (sheet) => {
			await expect(sheet.getByText("Офис", { exact: true })).toBeVisible();
			await expect(sheet.getByText("Москва, Тверская 1", { exact: true })).toBeVisible();
			await expect(sheet.getByText("Почему Казань?", { exact: true })).toBeVisible();
			await expect(sheet.getByText("Not shown", { exact: true })).toBeVisible();
			await expect(sheet.getByText("Казань, Баумана 10", { exact: true })).toHaveCount(0);
		});
	});
});
