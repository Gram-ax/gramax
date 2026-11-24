import { expect, type Page, test } from "@playwright/test";
import { env } from "@utils/utils";
import { randomUUID } from "crypto";
import { type DocportalServer, signIn, startDocportal } from "./docportalServer";
import { GES_ROUND_TRIP, READER_CATALOG } from "./quizCatalog";
import { getUserToken } from "./workspaceOwnerToken";

/**
 * Suggestions are queries colleagues searched and opened an article by: at least two different users, within 30 days,
 * offered only to whoever can read the catalog of the opened article. The history is written through the GES metrics
 * API with each user's own token, as the portal sends it, because GES reads the whole list once, on the first request
 * for suggestions after it starts, and answers from it for five minutes: the history has to be there before anything
 * asks. The queries are the same in every run, so a retry or another run on the same GES finds them counted the same.
 */

const OPEN_CATALOG = READER_CATALOG;
// READER cannot read it; the workspace owner and EDITOR can (`scripts/enterprise/test-local/data/repositories`).
const CLOSED_CATALOG = "editor";

const MOST_SEARCHED = "перевыпуск карты";
const ALSO_PER = "перевод на карту";
const NOT_PER = "платежное поручение";
const CLOSED = "пароль архива";

const ARTICLE_TITLE = "Перевыпуск карты";

const gesUrl = () => env("GES_URL");

const gesRequest = async (token: string, path: string, body?: unknown) => {
	const res = await fetch(`${gesUrl()}${path}`, {
		method: body === undefined ? "GET" : "POST",
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	if (!res.ok) throw new Error(`GES ${path} answered ${res.status}: ${await res.text()}`);
	return res.headers.get("content-type")?.includes("json") ? await res.json() : null;
};

/** One search of `query` whose result in `catalog` the user opened: the three calls the portal makes for it. */
const searchAndOpen = async (token: string, query: string, catalog: string) => {
	const metrics = (endpoint: string, body: unknown) =>
		gesRequest(token, `/enterprise/modules/metrics/${endpoint}`, body);
	const { id } = await metrics("createSearch", { searchSessionId: `e2e-${randomUUID()}`, query });
	const articleUrl = `/${catalog}/e2e-search-suggestions`;
	await metrics("createSearchResults", {
		searchAnalyticsId: id,
		results: [
			{
				articleUrl,
				catalogId: catalog,
				catalogName: catalog,
				itemType: "article",
				position: 1,
				isRecommended: false,
			},
		],
	});
	await metrics("updateSearchClick", { searchAnalyticsId: id, articleUrl });
};

const dialog = (page: Page) => page.getByRole("dialog", { name: "Search" });
const input = (page: Page) => dialog(page).getByPlaceholder("Enter query");
const list = (page: Page) => dialog(page).getByRole("listbox", { name: "Suggestions" });
const options = (page: Page) => list(page).getByRole("option");

/** The answer of GES to the suggestions for `text` reached the page, whatever it held. */
const suggestionsAnswered = (page: Page, text: string) =>
	page.waitForResponse(
		(res) =>
			res.url().includes("/api/search/metrics") &&
			new URL(res.url()).searchParams.get("endpoint") === "getSearchSuggestions" &&
			new URL(res.url()).searchParams.get("q") === text,
		{ timeout: GES_ROUND_TRIP },
	);

/** Signs `role` in on the portal's home page and opens the search there, which looks in every catalog. */
const openSearch = async (page: Page, server: DocportalServer, role: string) => {
	await signIn(page, server, "/", role);
	// A signed-in page renders again on the client, and a click before that is lost.
	await expect(async () => {
		await page.getByRole("button", { name: "Search", exact: true }).click({ timeout: 2000 });
		await expect(dialog(page)).toBeVisible({ timeout: 2000 });
	}).toPass({ timeout: GES_ROUND_TRIP });
};

const type = async (page: Page, text: string) => {
	const answered = suggestionsAnswered(page, text);
	await input(page).fill(text);
	await answered;
};

test.use({ locale: "en-US" });

test.describe("Search suggestions on a DocPortal", () => {
	test.describe.configure({ mode: "serial" });
	test.setTimeout(180_000);

	let server: DocportalServer;
	let ownerToken: string;
	let metricsWereEnabled: boolean;

	test.beforeAll(async () => {
		test.setTimeout(120_000);
		const portalUrl = `http://localhost:${env("GX_E2E_DOCPORTAL_PORT")}/`;
		const [owner, reader, editor] = await Promise.all(
			["WORKSPACE_OWNER", "READER", "EDITOR"].map((role) => getUserToken(role, portalUrl)),
		);
		ownerToken = owner;

		// The stand keeps the metrics module off; without it GES suggests nothing.
		metricsWereEnabled = (await gesRequest(owner, "/enterprise/config/metrics-config/get")).enabled;
		await gesRequest(owner, "/enterprise/config/metrics-config/set", { enabled: true });

		for (const token of [owner, reader, editor]) await searchAndOpen(token, MOST_SEARCHED, OPEN_CATALOG);
		for (const token of [owner, reader]) {
			await searchAndOpen(token, ALSO_PER, OPEN_CATALOG);
			await searchAndOpen(token, NOT_PER, OPEN_CATALOG);
		}
		for (const token of [owner, editor]) await searchAndOpen(token, CLOSED, CLOSED_CATALOG);

		server = await startDocportal({
			[OPEN_CATALOG]: {
				".doc-root.yaml": "title: E2E Search Suggestions\n",
				"perevypusk.md": `---\ntitle: ${ARTICLE_TITLE}\n---\n\nКак перевыпустить карту в отделении.\n`,
			},
		});
	});

	test.afterAll(async () => {
		await server?.stop();
		if (ownerToken && metricsWereEnabled !== undefined)
			await gesRequest(ownerToken, "/enterprise/config/metrics-config/set", { enabled: metricsWereEnabled });
	});

	test("offers colleagues' queries from the first letter, the most searched first, the typed letter set apart", async ({
		page,
	}) => {
		await openSearch(page, server, "READER");

		await type(page, "п");

		await expect(options(page)).toHaveText([MOST_SEARCHED, ALSO_PER, NOT_PER]);
		await expect(options(page).first().getByText("п", { exact: true })).toBeVisible();
	});

	test("keeps the queries that start with what is typed as the query grows", async ({ page }) => {
		await openSearch(page, server, "READER");
		await type(page, "п");
		await expect(options(page)).toHaveCount(3);

		await type(page, "пер");

		await expect(options(page)).toHaveText([MOST_SEARCHED, ALSO_PER]);
		await expect(options(page).first().getByText("пер", { exact: true })).toBeVisible();
	});

	test("searches for the highlighted suggestion on ArrowDown and Enter, and closes the list", async ({ page }) => {
		await openSearch(page, server, "READER");
		await type(page, "пер");
		await expect(options(page)).toHaveCount(2);

		await page.keyboard.press("ArrowDown");
		await expect(options(page).first()).toHaveAttribute("aria-selected", "true");
		await page.keyboard.press("Enter");

		await expect(input(page)).toHaveValue(MOST_SEARCHED);
		await expect(list(page)).toBeHidden();
		await expect(dialog(page).getByText(ARTICLE_TITLE, { exact: true })).toBeVisible({ timeout: GES_ROUND_TRIP });
	});

	test("closes the list on the first Escape and the search on the second", async ({ page }) => {
		await openSearch(page, server, "READER");
		await type(page, "п");
		await expect(list(page)).toBeVisible();

		await page.keyboard.press("Escape");

		await expect(list(page)).toBeHidden();
		await expect(dialog(page)).toBeVisible();
		await expect(input(page)).toHaveValue("п");

		await page.keyboard.press("Escape");

		await expect(dialog(page)).toBeHidden();
	});

	test("shows no list for a text nobody searched, and the search finds as before", async ({ page }) => {
		await openSearch(page, server, "READER");

		await type(page, "карту");

		await expect(list(page)).toBeHidden();
		await expect(dialog(page).getByText(ARTICLE_TITLE, { exact: true })).toBeVisible({ timeout: GES_ROUND_TRIP });
	});

	test("offers a query to a user who can read the catalog of the article it found", async ({ page }) => {
		await openSearch(page, server, "WORKSPACE_OWNER");

		await type(page, "па");

		await expect(options(page)).toHaveText([CLOSED]);
	});

	test("does not offer a reader a query that found an article only in a catalog closed to them", async ({ page }) => {
		await openSearch(page, server, "READER");

		await type(page, "па");

		await expect(list(page)).toBeHidden();
	});
});
