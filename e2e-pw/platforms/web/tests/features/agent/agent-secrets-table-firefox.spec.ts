import { catalogTest } from "@web/fixtures/catalog.fixture";
import { expect, firefox, type Locator, type Page } from "playwright/test";

catalogTest.use({
	startUrl: "/-/-/-/-/secrets-test/test-article",
	files: {
		"secrets-test": {
			"doc-root.yml": "title: Secrets Test\nsyntax: xml\n",
			"test-article.md": "---\ntitle: Test Article\n---\n\nBody",
		},
	},
});

// The keys tab is shown only where the agent is available: in GES, with an AI server configured.
const enableAgentSettings = async (page: Page) => {
	await page.evaluate(async () => {
		const app = await window.app!;
		const workspaceConfig = app.wm.getWorkspaceConfig(app.wm.current().path())?.config;
		if (!workspaceConfig) throw new Error("Workspace config is not available");
		const currentConfig = workspaceConfig.inner();
		workspaceConfig.update({
			...currentConfig,
			enterprise: { ...(currentConfig.enterprise ?? {}), gesUrl: "http://mock-ges.local" },
		});
		await workspaceConfig.save();
		await app.em.setGesUrl("http://mock-ges.local");
		await window.debug.setWorkspaceAi("https://e2e-ai.local", "e2e-api-key");
	});
	await page.reload({ waitUntil: "domcontentloaded" });
};

const openKeysAndPasswords = async (page: Page) => {
	await page.getByRole("button", { name: "Account" }).click();
	await page.getByRole("menuitem", { name: "Settings" }).click();

	const dialog = page.getByRole("dialog");
	await dialog.getByText("AI agent", { exact: true }).click();
	await dialog.getByText("Keys and passwords", { exact: true }).click();
	await dialog.getByRole("button", { name: "Add", exact: true }).click();
	await expect(dialog.getByRole("columnheader", { name: "Type" })).toBeVisible();
	return dialog;
};

// The web app does not boot in headless Firefox, so the dialog is rendered in Chromium and its markup,
// with every stylesheet of the page, is laid out again in Firefox. `args: []` drops the project's
// Chromium flags, which the runner passes to every launch and Firefox dies on.
const snapshotWithStyles = (dialog: Locator) =>
	dialog.evaluate((element) => {
		const css = [...document.styleSheets]
			.flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
			.join("\n");
		const root = document.documentElement;
		return `<!doctype html><html class="${root.className}" style="${root.getAttribute("style") ?? ""}"><head><style>${css}</style></head><body>${element.outerHTML}</body></html>`;
	});

const typeColumnWidthInFirefox = async (html: string) => {
	const browser = await firefox.launch({ args: [] });
	try {
		const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
		await page.setContent(html, { waitUntil: "domcontentloaded" });
		return await page
			.getByRole("columnheader", { name: "Type" })
			.evaluate((cell) => cell.getBoundingClientRect().width);
	} finally {
		await browser.close();
	}
};

catalogTest.describe("Keys and passwords table", () => {
	catalogTest("keeps its column widths in Firefox", async ({ catalogPage, sharedPage }) => {
		await enableAgentSettings(sharedPage);
		await catalogPage.waitForLoad();
		await sharedPage.evaluate(() =>
			window.debug.setAgentChatHealthcheck({ status: "available", target: "enterprise" }),
		);

		const dialog = await openKeysAndPasswords(sharedPage);
		const width = await typeColumnWidthInFirefox(await snapshotWithStyles(dialog));

		// `w-28` is 112px; the broken layout stretched every column to millions of pixels (#1034).
		expect(width).toBeLessThan(200);
	});
});
