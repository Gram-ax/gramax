import { expect, type Page, test } from "@playwright/test";
import { env } from "@utils/utils";
import { readFileSync } from "fs";
import xxhash from "xxhash-wasm";
import { type DocportalServer, signIn, startDocportal } from "./docportalServer";
import {
	article,
	commitCatalog,
	commitOtherArticle,
	GES_ROUND_TRIP,
	inTraining,
	READER_CATALOG,
	refreshCatalog,
} from "./quizCatalog";
import { getUserToken } from "./workspaceOwnerToken";

const CATALOG = READER_CATALOG;
const READER_MAIL = "reader@test.com";

const capital = (run: number) => `<question id="capital" type="one" required="true">
  Столица России ${run}

  <questionAnswer answerId="msk" correct="true">
    Москва
  </questionAnswer>
  <questionAnswer answerId="kzn">
    Казань
  </questionAnswer>
</question>`;

const format = (run: number) => `<question id="format" type="one" required="true">
  Удобный формат ${run}

  <questionAnswer answerId="online">
    Онлайн
  </questionAnswer>
  <questionAnswer answerId="office">
    Офис
  </questionAnswer>
</question>`;

const surveyArticle = (title: string, run: number) =>
	`---\ntitle: ${title}\nquiz:\n  mode: survey\n---\n\n${format(run)}\n`;

const answerAndSend = async (page: Page, option: string) => {
	await expect(page.getByRole("button", { name: "Send answers" })).toBeVisible({ timeout: GES_ROUND_TRIP });
	await page.getByText(option, { exact: true }).click();

	const submitted = page.waitForResponse(
		(res) => res.url().includes("/api/enterprise/quiz/answers/get") && res.request().method() === "POST",
		{ timeout: GES_ROUND_TRIP },
	);
	await page.getByRole("button", { name: "Send answers" }).click();
	expect((await submitted).ok()).toBe(true);
};

const attachShot = async (page: Page, name: string) =>
	test.info().attach(name, {
		body: await page.screenshot({ path: `report/screenshots/${name}.png` }),
		contentType: "image/png",
	});

test.use({ locale: "en-US" });

test.describe("Quiz analytics on a DocPortal and in the admin panel", () => {
	test.describe.configure({ mode: "serial" });
	test.setTimeout(240_000);

	let server: DocportalServer;
	let testTitle: string;
	let surveyTitle: string;
	let testSlug: string;
	let surveySlug: string;

	test.beforeAll(async () => {
		test.setTimeout(120_000);
		const run = Date.now();
		testTitle = `Quiz analytics test ${run}`;
		surveyTitle = `Quiz analytics survey ${run}`;
		testSlug = `analytics-test-${run}`;
		surveySlug = `analytics-survey-${run}`;
		server = await startDocportal(
			{
				[CATALOG]: {
					".doc-root.yaml": "title: E2E Quiz Analytics\nsyntax: xml\n",
					[`${testSlug}.md`]: article(testTitle, capital(run)),
					[`${surveySlug}.md`]: surveyArticle(surveyTitle, run),
					"neighbour.md": article("Neighbour", "Before the colleague's edit"),
				},
			},
			{},
			(root) => commitCatalog(root, CATALOG),
		);
	});

	test.afterAll(async () => {
		await server?.stop();
	});

	test.describe("a test that cannot be retaken", () => {
		test("scores the reader's first attempt", async ({ page }) => {
			await signIn(page, server, `/${CATALOG}/${testSlug}`, "READER");
			await answerAndSend(page, "Москва");

			await expect(page.getByText("Test passed, 1 of 1 correct", { exact: true }).first()).toBeVisible();
		});

		test("shows the past result after a commit to another article and offers no new attempt", async ({ page }) => {
			commitOtherArticle(
				server.root,
				CATALOG,
				"neighbour.md",
				article("Neighbour", "After the colleague's edit"),
			);
			await refreshCatalog(server, CATALOG);

			await signIn(page, server, `/${CATALOG}/${testSlug}`, "READER");

			await expect(page.getByText("Test passed, 1 of 1 correct", { exact: true }).first()).toBeVisible({
				timeout: GES_ROUND_TRIP,
			});
			await expect(page.getByRole("button", { name: "Send answers" })).toHaveCount(0);
		});

		test("refuses a direct answer to the version registered at the new commit with 409", async ({ page }) => {
			const ges = env("GES_URL");
			const owner = await getUserToken("WORKSPACE_OWNER", `${server.url}/`);
			const reader = await getUserToken("READER", `${server.url}/`);
			const authorized = (token: string) => ({ Authorization: `Bearer ${token}` });
			const articlePath = `${CATALOG}/${testSlug}.md`;

			await signIn(page, server, `/${CATALOG}/${testSlug}`, "READER");
			const viaApp = await page.request.post(
				`${server.url}/api/enterprise/quiz/answers/get?catalogName=${CATALOG}&articlePath=${encodeURIComponent(articlePath)}`,
				{ data: { answers: [{ questionId: "capital", answersIds: { kzn: true } }] } },
			);
			expect(viaApp.ok(), `${viaApp.status()} ${await viaApp.text()}`).toBe(true);

			const { h32 } = await xxhash();
			const from = new Date(Date.now() - 24 * 3600_000).toISOString();
			const to = new Date(Date.now() + 24 * 3600_000).toISOString();
			const listed = await fetch(
				`${ges}/enterprise/modules/quiz/answer/get-with-user?users=${encodeURIComponent(JSON.stringify([READER_MAIL]))}&articleId=${h32(articlePath)}&from=${from}&to=${to}`,
				{ headers: authorized(owner) },
			);
			expect(listed.ok).toBe(true);
			const { data } = (await listed.json()) as { data: { test_id: number | string }[] };
			expect(data, "one attempt of this article, made at the first commit").toHaveLength(1);

			const direct = await fetch(`${ges}/enterprise/modules/quiz/answer/add`, {
				method: "POST",
				headers: { "Content-Type": "application/json", ...authorized(reader) },
				body: JSON.stringify({
					test_id: Number(data[0].test_id),
					answers: [{ questionId: "capital", answersIds: { kzn: true } }],
				}),
			});
			expect(direct.status).toBe(409);
		});
	});

	test.describe("Tests and surveys in the admin panel", () => {
		test("keeps a survey answer for the dashboard", async ({ page }) => {
			await signIn(page, server, `/${CATALOG}/${surveySlug}`, "READER");
			await answerAndSend(page, "Онлайн");

			await expect(page.getByText("Answers sent", { exact: true })).toBeVisible();
		});

		test("lists a form as one row with one version and opens its dashboard", async ({ browser }) => {
			await inTraining(browser, async (page) => {
				const row = page.getByRole("row", { name: new RegExp(testTitle) });
				await expect(row).toHaveCount(1, { timeout: GES_ROUND_TRIP });
				const columns = await page.getByRole("columnheader").allInnerTexts();
				const questions = row.getByRole("cell").nth(columns.findIndex((text) => text.trim() === "Questions"));
				await expect(questions).toHaveText("1");
				await expect(page.getByRole("row", { name: new RegExp(surveyTitle) })).toHaveCount(1);
				await attachShot(page, "forms-list");

				await expect(row.getByRole("button", { name: "Show versions" })).toHaveCount(0);

				await row.getByRole("button", { name: testTitle }).click();
				await expect(page.getByRole("group", { name: "Participants" })).toHaveText(/^Participants\s*1$/, {
					timeout: GES_ROUND_TRIP,
				});
				await attachShot(page, "test-dashboard");
			});
		});

		test("shows one answer on the survey dashboard", async ({ browser }) => {
			await inTraining(browser, async (page) => {
				await page
					.getByRole("row", { name: new RegExp(surveyTitle) })
					.getByRole("button", { name: surveyTitle })
					.click();

				await expect(page.getByRole("group", { name: "Answers", exact: true })).toHaveText(/^Answers\s*1$/, {
					timeout: GES_ROUND_TRIP,
				});
				await attachShot(page, "survey-dashboard");
			});
		});

		test("exports the answers to a file", async ({ browser }) => {
			await inTraining(browser, async (page) => {
				await page
					.getByRole("row", { name: new RegExp(testTitle) })
					.getByRole("button", { name: testTitle })
					.click();
				await expect(page.getByRole("group", { name: "Participants" })).toHaveText(/^Participants\s*1$/, {
					timeout: GES_ROUND_TRIP,
				});

				await page.getByRole("button", { name: "Actions" }).click();
				const [download] = await Promise.all([
					page.waitForEvent("download", { timeout: GES_ROUND_TRIP }),
					page.getByRole("menuitem", { name: "Export CSV" }).click(),
				]);

				expect(download.suggestedFilename()).toMatch(/\.csv$/);
				const path = await download.path();
				expect(readFileSync(path).byteLength).toBeGreaterThan(0);
			});
		});
	});
});
