import { type BrowserContext, expect, type Locator, type Page, test } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import { env } from "@utils/utils";
import EnterpriseCreds from "@web/enterprise/pom/enterprise.pom";
import { SsoPom } from "@web/enterprise/pom/sso.pom";
import { type DocportalServer, signIn, startDocportal } from "./docportalServer";
import { GES_ROUND_TRIP } from "./quizCatalog";
import { getWorkspaceOwnerToken } from "./workspaceOwnerToken";

/**
 * The dictionary of synonyms is kept by the admin panel of the web app (page Search of the GES admin) and reaches the
 * search of a DocPortal with the GES config the portal reads when it starts. The spec starts from an empty dictionary
 * and puts back what the stand had.
 */

const WEB_URL = `http://localhost:${Number(process.env.GX_E2E_WEB_PORT) || 6001}`;
const CATALOG = "e2e-search-synonyms";
const ARTICLE_TITLE = "Подписание актов";

type SearchSettings = { suggestions: unknown; synonyms: { enabled: boolean; groups: string[][] } };

const searchConfig = (token: string) => {
	const url = (action: "get" | "set") => `${env("GES_URL")}/enterprise/config/search/${action}`;
	const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
	return {
		get: async (): Promise<SearchSettings> => {
			const res = await fetch(url("get"), { headers });
			if (!res.ok) throw new Error(`GES search/get answered ${res.status}`);
			return (await res.json()) as SearchSettings;
		},
		set: async (settings: SearchSettings) => {
			const res = await fetch(url("set"), { method: "POST", headers, body: JSON.stringify(settings) });
			if (!res.ok) throw new Error(`GES search/set answered ${res.status}: ${await res.text()}`);
		},
	};
};

/** The Search page of the workspace owner's admin panel in the web app. */
const openSearchSettings = async (page: Page): Promise<Locator> => {
	await gotoWhenReady(page, "/");
	await new SsoPom(page).signIn(new EnterpriseCreds().workspaceOwner);

	const switcher = page.getByTestId("switch-workspace");
	const workspace = (await switcher.innerText()).trim();
	const admin = page.getByRole("dialog");
	await expect(async () => {
		if (await admin.isVisible()) return;
		if (!(await page.getByRole("menu").isVisible())) await switcher.click();
		await page.getByRole("menuitem", { name: workspace }).getByRole("button").click();
		await expect(admin).toBeVisible({ timeout: 5000 });
	}).toPass({ timeout: GES_ROUND_TRIP });
	await admin.getByRole("button", { name: "Portal search", exact: true }).click();
	await expect(admin.getByText("Synonyms", { exact: true })).toBeVisible({ timeout: GES_ROUND_TRIP });
	return admin;
};

/** Searches the portal from its home page, which looks in every catalog. */
const searchPortal = async (page: Page, server: DocportalServer, text: string) => {
	await signIn(page, server, "/");
	const dialog = page.getByRole("dialog", { name: "Search" });
	// A signed-in page renders again on the client, and a click before that is lost.
	await expect(async () => {
		await page.getByRole("button", { name: "Search", exact: true }).click({ timeout: 2000 });
		await expect(dialog).toBeVisible({ timeout: 2000 });
	}).toPass({ timeout: GES_ROUND_TRIP });
	await dialog.getByPlaceholder("Enter query").fill(text);
	return dialog;
};

const portalTree = {
	[CATALOG]: {
		".doc-root.yaml": "title: E2E Search Synonyms\n",
		"akty.md": `---\ntitle: ${ARTICLE_TITLE}\n---\n\nАкты подписываются через электронный документооборот.\n`,
	},
};

test.use({ locale: "en-US" });

test.describe("Dictionary of search synonyms", () => {
	test.describe.configure({ mode: "serial" });
	test.setTimeout(180_000);

	let context: BrowserContext;
	let admin: Locator;
	let config: ReturnType<typeof searchConfig>;
	let original: SearchSettings | undefined;

	const save = async () => {
		const saved = admin
			.page()
			.waitForResponse((res) => res.url().endsWith("/enterprise/config/search/set"), { timeout: GES_ROUND_TRIP });
		await admin.getByRole("button", { name: "Save", exact: true }).click();
		expect((await saved).ok()).toBe(true);
		await expect(admin.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
	};
	const savedGroups = async () => (await config.get()).synonyms.groups;
	const wordInput = () => admin.getByPlaceholder("Type a word and press Enter");
	const typeWords = async (input: Locator, ...words: string[]) => {
		for (const word of words) {
			await input.fill(word);
			await input.press("Enter");
		}
	};
	const find = (word: string) => admin.getByPlaceholder("Find a word...").fill(word);

	test.beforeAll(async ({ browser }) => {
		test.setTimeout(120_000);
		const token = await getWorkspaceOwnerToken(`http://localhost:${env("GX_E2E_DOCPORTAL_PORT")}/`);
		config = searchConfig(token);
		original = await config.get();
		await config.set({ ...original, synonyms: { enabled: true, groups: [] } });

		context = await browser.newContext({ baseURL: WEB_URL, locale: "en-US", ignoreHTTPSErrors: true });
		await context.addInitScript(() => {
			window.localStorage.setItem("NO_DESKTOP", "1");
			window.localStorage.setItem("NO_PRINT", "1");
		});
		admin = await openSearchSettings(await context.newPage());
	});

	test.afterAll(async () => {
		await context?.close();
		if (original) await config.set(original);
	});

	test("does not find an article by an abbreviation the dictionary does not know", async ({ page }) => {
		const server = await startDocportal(portalTree);
		try {
			const dialog = await searchPortal(page, server, "ЭДО");

			await expect(dialog.getByText("No articles found")).toBeVisible({ timeout: GES_ROUND_TRIP });
			await expect(dialog.getByText(ARTICLE_TITLE, { exact: true })).toHaveCount(0);
		} finally {
			await server.stop();
		}
	});

	test("saves a group of words typed with Enter", async () => {
		await expect(admin.getByText("No synonyms yet")).toBeVisible();

		await admin.getByRole("button", { name: "Add group" }).click();
		await typeWords(wordInput(), "ЭДО", "электронный документооборот");
		await save();

		await expect(admin.getByText("эдо", { exact: true })).toBeVisible();
		await expect(admin.getByText("электронный документооборот", { exact: true })).toBeVisible();
		expect(await savedGroups()).toEqual([["эдо", "электронный документооборот"]]);
	});

	test("leaves an empty group out of the saved dictionary", async () => {
		await admin.getByRole("button", { name: "Add group" }).click();
		await admin.getByRole("button", { name: "Add group" }).click();
		// A new group goes to the end of the list.
		await typeWords(wordInput().last(), "карта", "пластик");
		await save();

		expect(await savedGroups()).toEqual([
			["эдо", "электронный документооборот"],
			["карта", "пластик"],
		]);
		await expect(wordInput()).toHaveCount(2);
	});

	test("shows only the groups that hold the word looked for", async () => {
		await find("ЭДО");

		await expect(admin.getByText("электронный документооборот", { exact: true })).toBeVisible();
		await expect(admin.getByText("пластик", { exact: true })).toHaveCount(0);

		await find("");
		await expect(admin.getByText("пластик", { exact: true })).toBeVisible();
	});

	test("flags a word that is already in another group and disables Save", async () => {
		await admin.getByRole("button", { name: "Add group" }).click();
		await typeWords(wordInput().last(), "Карта");

		await expect(admin.getByText("The word is already in another group: карта").first()).toBeVisible();
		await expect(wordInput().last()).toHaveAttribute("aria-invalid", "true");
		await expect(admin.getByRole("button", { name: "Save", exact: true })).toBeDisabled();

		await admin.getByRole("button", { name: "Delete group" }).last().click();
		await expect(admin.getByText("The word is already in another group: карта")).toHaveCount(0);
	});

	test("removes a word with the cross of its tag", async () => {
		await find("пластик");
		await expect(wordInput()).toHaveCount(1);

		// The cross of a tag is named only "Удалить" by the UI kit, so it is told apart by its place: the second tag.
		await admin.getByLabel("Удалить", { exact: true }).nth(1).click();
		await expect(admin.getByText("пластик", { exact: true })).toHaveCount(0);
		await save();

		expect(await savedGroups()).toEqual([["эдо", "электронный документооборот"], ["карта"]]);
	});

	test("deletes a group", async () => {
		await find("карта");
		await expect(wordInput()).toHaveCount(1);

		await admin.getByRole("button", { name: "Delete group" }).click();
		await save();
		await find("");

		await expect(admin.getByText("карта", { exact: true })).toHaveCount(0);
		expect(await savedGroups()).toEqual([["эдо", "электронный документооборот"]]);
	});

	test("finds an article by a synonym on a DocPortal started after the save", async ({ page }) => {
		const server = await startDocportal(portalTree);
		try {
			const dialog = await searchPortal(page, server, "ЭДО");

			await expect(dialog.getByText(ARTICLE_TITLE, { exact: true })).toBeVisible({ timeout: GES_ROUND_TRIP });
		} finally {
			await server.stop();
		}
	});
});
