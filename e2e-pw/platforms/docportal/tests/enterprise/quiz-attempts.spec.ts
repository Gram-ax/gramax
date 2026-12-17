import { expect, type Page, test } from "@playwright/test";
import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { type DocportalServer, signIn, startDocportal } from "./docportalServer";
import { commitCatalog, GES_ROUND_TRIP, inQuizReport, inTraining, READER_CATALOG } from "./quizCatalog";

const START = "**/api/enterprise/quiz/attempts/start?*";
const SAVE = "**/api/enterprise/quiz/attempts/save?*";
const SUBMIT = "**/api/enterprise/quiz/answers/get?*";
const LATEST = "**/api/enterprise/quiz/getTestResult?*";
const unsupported =
	"Tests with a time or attempt limit require an up-to-date Gramax Enterprise Server. Contact your administrator.";
const question = (run: string) => `<question id="choice" type="one" required="true">
  Choice ${run}

  <questionAnswer answerId="yes" correct="true">
    Correct answer
  </questionAnswer>
  <questionAnswer answerId="no">
    Wrong answer
  </questionAnswer>
</question>`;
const written = `<question id="written" type="text" required="true">
  Required explanation

  <questionAnswer answerId="text">
  </questionAnswer>
</question>`;
const card = (page: Page) => page.getByRole("region", { name: "Test", exact: true });
const footer = (page: Page) => page.getByRole("status").filter({ hasText: /./ }).last();
const retake = (page: Page) => page.getByRole("button", { name: "Start over", exact: true });
const answer = (page: Page) => page.getByRole("radio", { name: "Correct answer", exact: true });
const saved = (page: Page) => expect(card(page).getByText("Answers saved", { exact: true })).toBeVisible();
const submit = (page: Page) => page.getByRole("button", { name: "Send answers", exact: true }).click();
const timer = (page: Page) => page.getByRole("button", { name: /^\d+:\d{2} remaining$/ });
const seconds = (label: string) => {
	const [minutes, seconds] = label.split(" ")[0].split(":").map(Number);
	return minutes * 60 + seconds;
};

test.use({ locale: "en-US", ignoreHTTPSErrors: true });
test.describe("Quiz attempts on a DocPortal", () => {
	test.setTimeout(180_000);
	let server: DocportalServer;
	let title: string;
	let path: string;

	const open = async (page: Page, settings = "timeLimit: 1\n  canRetake: true\n  maxAttempts: 2", extra = "") => {
		const run = randomUUID();
		title = `Attempt ${run}`;
		path = `/${READER_CATALOG}/attempt-${run}`;
		server = await startDocportal(
			{
				[READER_CATALOG]: {
					".doc-root.yaml": "title: E2E attempts\nsyntax: xml\n",
					[`attempt-${run}.md`]: `---\ntitle: ${title}\nquiz:\n  ${settings}\n---\n\nArticle introduction remains readable.\n\n${question(run)}\n\n${extra}\n`,
				},
			},
			{},
			(root) => commitCatalog(root, READER_CATALOG),
		);
		await signIn(page, server, path, "READER");
	};
	const start = async (page: Page) => {
		const started = page.waitForResponse(
			(response) =>
				response.url().includes("/api/enterprise/quiz/attempts/start") &&
				response.request().method() === "POST",
		);
		await page.getByRole("button", { name: "Start test", exact: true }).click({ timeout: GES_ROUND_TRIP });
		await expect(answer(page)).toBeVisible({ timeout: GES_ROUND_TRIP });
		const response = await started;
		expect(response.ok()).toBe(true);
		const attempt = await response.json();
		expect(attempt.attemptId).toBeGreaterThan(0);
		expect(attempt.timeLimitSeconds).toBe(60);
		return attempt;
	};
	test.afterEach(async () => {
		await server?.stop();
	});

	test("restores the server draft and remaining time after reload without consuming another slot", async ({
		page,
	}) => {
		await open(page);
		await expect(page.getByText("Article introduction remains readable.", { exact: true })).toBeVisible();
		await expect(answer(page)).toHaveCount(0);
		await expect(page.getByText(/^Choice /)).toHaveCount(0);
		await start(page);
		await answer(page).click();
		await saved(page);
		const before = seconds(await timer(page).first().getAttribute("aria-label"));
		await page.reload();
		await expect(answer(page)).toBeChecked({ timeout: GES_ROUND_TRIP });
		await expect(card(page)).toContainText(/\d+:\d{2} left, answered 1 of \d+/);
		await expect
			.poll(async () => seconds(await timer(page).first().getAttribute("aria-label")))
			.toBeLessThan(before);
	});

	test("shares a draft across browser contexts and finalizes concurrent submits once", async ({ page, browser }) => {
		await open(page);
		const attempt = await start(page);
		await answer(page).click();
		await saved(page);
		const other = await browser.newContext({ locale: "en-US", ignoreHTTPSErrors: true });
		try {
			const second = await other.newPage();
			let restored: Promise<{ attempt: { attemptId: number } }>;
			second.on("response", (response) => {
				if (response.url().includes("/api/enterprise/quiz/getTestResult")) restored = response.json();
			});
			await signIn(second, server, path, "READER");
			await expect(answer(second)).toBeChecked({ timeout: GES_ROUND_TRIP });
			expect((await restored).attempt.attemptId).toBe(attempt.attemptId);
			const responses = [page, second].map((p) =>
				p.waitForResponse(
					(response) =>
						response.url().includes("/api/enterprise/quiz/answers/get") &&
						response.request().method() === "POST",
				),
			);
			await Promise.all([submit(page), submit(second)]);
			const results = await Promise.all((await Promise.all(responses)).map((response) => response.json()));
			expect(results[0]).toEqual(results[1]);
			for (const p of [page, second]) {
				await expect(footer(p)).toContainText("Attempts left 1");
				await p.reload();
				await expect(footer(p)).toContainText("Attempts left 1", { timeout: GES_ROUND_TRIP });
			}
		} finally {
			await other.close();
		}
	});

	test("submits partial answers after a real minute and reports the same timeout score and duration", async ({
		page,
		browser,
	}) => {
		const unanswered = question("Required second choice")
			.replace('id="choice"', 'id="second"')
			.replaceAll('answerId="yes"', 'answerId="yes2"')
			.replaceAll('answerId="no"', 'answerId="no2"')
			.replace("Correct answer", "Unanswered correct")
			.replace("Wrong answer", "Unanswered wrong");
		await open(page, "timeLimit: 1\n  canRetake: true\n  maxAttempts: 2\n  countOfCorrectAnswers: 2", unanswered);
		await start(page);
		await answer(page).click();
		await saved(page);
		await expect(page.getByRole("radio", { name: "Unanswered correct", exact: true })).not.toBeChecked();
		await expect(page.getByText("Required questions left", { exact: true })).toBeVisible();
		await expect(footer(page)).toContainText("Time is up, 1 of 2 correct", { timeout: 75_000 });
		await inQuizReport(browser, title, async (sheet) => {
			await expect(sheet.getByText(/Duration: 1:00.*Time expired/)).toBeVisible();
			await expect(sheet.getByText("1 of 2", { exact: true })).toBeVisible();
		});
		await inTraining(browser, async (report) => {
			await report.getByRole("row", { name: new RegExp(title) }).click({ timeout: GES_ROUND_TRIP });
			await report.getByRole("button", { name: "Actions", exact: true }).click();
			const download = report.waitForEvent("download");
			await report.getByRole("menuitem", { name: "Export CSV", exact: true }).click();
			const csv = readFileSync(await (await download).path(), "utf8");
			expect(csv).toContain("reader@test.com");
			expect(csv).toContain("Time expired");
			expect(csv).toContain('"Time expired",1,2,60,');
		});
	});

	for (const mode of ["timed", "untimed", "survey"]) {
		test(`${mode} exhausts two attempts and keeps retake unavailable after reload`, async ({ page }) => {
			await open(
				page,
				`${mode === "timed" ? "timeLimit: 1\n  " : ""}mode: ${mode === "survey" ? "survey" : "test"}\n  canRetake: true\n  maxAttempts: 2`,
			);
			for (let attempt = 1; attempt <= 2; attempt++) {
				if (mode === "timed") await start(page);
				else await expect(timer(page)).toHaveCount(0);
				await answer(page).click();
				await submit(page);
				if (attempt === 1) await retake(page).click({ timeout: GES_ROUND_TRIP });
			}
			const exhaustedText = mode === "survey" ? "Answers sent" : "Attempts left 0";
			await expect(footer(page)).toContainText(exhaustedText);
			await expect(page.getByRole("button", { name: "Start over", exact: true })).toHaveCount(0);
			await page.reload();
			await expect(footer(page)).toContainText(exhaustedText, { timeout: GES_ROUND_TRIP });
			await expect(page.getByRole("button", { name: "Start over", exact: true })).toHaveCount(0);
		});
	}

	test("coalesces draft edits into at most two requests", async ({ page }) => {
		await open(page, "timeLimit: 1\n  canRetake: true\n  maxAttempts: 2", written);
		await start(page);
		let requests = 0;
		await page.route(SAVE, async (route) => {
			expect(route.request().method()).toBe("POST");
			requests++;
			await route.continue();
		});
		await page.getByPlaceholder("Write the answer").pressSequentially("A draft typed one character at a time");
		await saved(page);
		expect(requests).toBeGreaterThan(0);
		expect(requests).toBeLessThanOrEqual(2);
	});

	test("retries a failed draft save in the same attempt", async ({ page }) => {
		await open(page);
		const attempt = await start(page);
		const ids: number[] = [];
		await page.route(SAVE, async (route) => {
			ids.push(route.request().postDataJSON().attemptId);
			if (ids.length === 1) await route.abort("internetdisconnected");
			else await route.continue();
		});
		await answer(page).click();
		await expect(card(page).getByText("Could not save answers. Try saving again.", { exact: true })).toBeVisible();
		await card(page).getByRole("button", { name: "Retry", exact: true }).click();
		await saved(page);
		expect(ids).toEqual([attempt.attemptId, attempt.attemptId]);
		await page.reload();
		await expect(answer(page)).toBeChecked({ timeout: GES_ROUND_TRIP });
		await expect(card(page)).toContainText(/\d+:\d{2} left, answered 1 of \d+/);
	});

	test("retries a failed submit without spending another attempt", async ({ page }) => {
		await open(page);
		await start(page);
		await answer(page).click();
		await saved(page);
		const ids: number[] = [];
		await page.route(SUBMIT, async (route) => {
			ids.push(route.request().postDataJSON().attemptId);
			if (ids.length === 1) await route.abort("internetdisconnected");
			else await route.continue();
		});
		await submit(page);
		await expect(page.getByText("Couldn't send", { exact: true })).toBeVisible();
		await expect(
			page.getByText(
				"Submission is not confirmed. Check your connection and try again before leaving this page.",
				{ exact: true },
			),
		).toBeVisible();
		await expect(
			page.getByText("Your answers are saved on this device. Check your connection.", { exact: true }),
		).toHaveCount(0);
		await page.getByRole("button", { name: "Retry", exact: true }).click();
		await expect(footer(page)).toContainText("Attempts left 1");
		expect(ids).toHaveLength(2);
		expect(ids[0]).toBeGreaterThan(0);
		expect(ids[1]).toBe(ids[0]);
	});

	for (const mode of ["test", "survey"]) {
		test(`ordinary ${mode} recovers initial state failures with Retry and online without losing active answers`, async ({
			page,
		}) => {
			let unavailable = true;
			let reads = 0;
			await page.route(LATEST, async (route) => {
				reads++;
				if (unavailable) await route.abort("internetdisconnected");
				else await route.continue();
			});
			await open(page, `mode: ${mode}\n  canRetake: true`);
			const failure = card(page).getByText("Could not connect to the server. Check your connection and retry.", {
				exact: true,
			});
			await expect(failure).toBeVisible();
			await expect(page.getByRole("button", { name: "Send answers", exact: true })).toHaveCount(0);
			unavailable = false;
			await card(page).getByRole("button", { name: "Retry", exact: true }).click();
			await expect(answer(page)).toBeEnabled();
			await answer(page).click();
			await expect(answer(page)).toBeChecked();
			const recoveredReads = reads;
			await page.evaluate(() => {
				for (const event of ["online", "focus", "pageshow"]) window.dispatchEvent(new Event(event));
			});
			await expect(answer(page)).toBeChecked();
			expect(reads).toBe(recoveredReads);
			unavailable = true;
			await page.reload();
			await expect(failure).toBeVisible();
			unavailable = false;
			await page.evaluate(() => window.dispatchEvent(new Event("online")));
			await expect(answer(page)).toBeEnabled();
			await expect(answer(page)).toBeChecked();
			await expect(page.getByRole("button", { name: "Send answers", exact: true })).toBeEnabled();
		});
		test(`${mode} retries a failed state read after accepted submission without adding another answer`, async ({
			page,
		}) => {
			let committed = false;
			let failedRead = false;
			let submissions = 0;
			await page.route(SUBMIT, async (route) => {
				submissions++;
				const response = await route.fetch();
				expect(response.ok()).toBe(true);
				committed = true;
				await route.fulfill({ response });
			});
			await page.route(LATEST, async (route) => {
				if (committed && !failedRead) {
					failedRead = true;
					await route.abort("internetdisconnected");
				} else await route.continue();
			});
			await open(page, `mode: ${mode}\n  canRetake: true\n  maxAttempts: 2`);
			await answer(page).click();
			await submit(page);
			await expect(
				card(page).getByText("Could not connect to the server. Check your connection and retry.", {
					exact: true,
				}),
			).toBeVisible();
			await expect(page.getByText("Couldn't send", { exact: true })).toHaveCount(0);
			await expect(page.getByRole("button", { name: "Send answers", exact: true })).toHaveCount(0);
			await expect(page.getByRole("button", { name: "Start over", exact: true })).toHaveCount(0);
			const finishedText = mode === "survey" ? "Answers sent" : "Attempts left 1";
			await card(page).getByRole("button", { name: "Retry", exact: true }).click();
			await expect(footer(page)).toContainText(finishedText);
			expect(submissions).toBe(1);
			expect(failedRead).toBe(true);
			await page.reload();
			await expect(footer(page)).toContainText(finishedText, { timeout: GES_ROUND_TRIP });
			expect(submissions).toBe(1);
		});
	}

	for (const limited of [true, false]) {
		test(`old server ${limited ? "blocks a limited test" : "allows an unlimited form"}`, async ({ page }) => {
			await page.route(LATEST, (route) =>
				route.fulfill({ json: { supportsAttempts: false, result: null, attempt: null, attemptsLeft: null } }),
			);
			await open(page, limited ? "timeLimit: 1" : "canRetake: true");
			if (limited) {
				await expect(page.getByText(unsupported, { exact: true })).toBeVisible();
				await expect(answer(page)).toHaveCount(0);
				await expect(page.getByRole("button", { name: "Start test", exact: true })).toHaveCount(0);
			} else {
				await answer(page).click();
				await submit(page);
				await expect(retake(page)).toBeVisible();
			}
		});
	}

	test("blocks a limited form when start reports unsupported", async ({ page }) => {
		await open(page);
		await page.route(START, (route) =>
			route.fulfill({ status: 404, json: { props: { quizCode: "unsupported" } } }),
		);
		await page.getByRole("button", { name: "Start test", exact: true }).click({ timeout: GES_ROUND_TRIP });
		await expect(page.getByText(unsupported, { exact: true })).toBeVisible();
		await expect(answer(page)).toHaveCount(0);
	});

	test("the first narrow toolbar timer scrolls to the card and answers accept keyboard input", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await open(
			page,
			"timeLimit: 1\n  canRetake: true\n  maxAttempts: 2",
			Array.from({ length: 25 }, (_, i) => `Reading paragraph ${i}.`).join("\n\n"),
		);
		await expect(answer(page)).toHaveCount(0);
		await start(page);
		await expect(card(page)).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(answer(page)).toBeFocused();
		await page.keyboard.press("Space");
		await expect(answer(page)).toBeChecked();
		await page.getByText("Reading paragraph 24.", { exact: true }).scrollIntoViewIfNeeded();
		await expect(timer(page)).toHaveCount(1);
		await expect(
			page
				.getByRole("toolbar")
				.filter({ has: timer(page) })
				.getByRole("button")
				.first(),
		).toHaveAccessibleName(/^\d+:\d{2} remaining$/);
		await timer(page).click();
		await expect(card(page)).toBeInViewport();
	});
});
