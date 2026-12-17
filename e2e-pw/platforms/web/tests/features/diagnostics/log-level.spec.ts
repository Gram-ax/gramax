import { expect, type Page } from "@playwright/test";
import { homeTest } from "@web/fixtures/home.fixture";
import JSZip from "jszip";

const UPLOAD_URL = "https://telemetry.gram.ax/upload";
const CORS_HEADERS = {
	"Access-Control-Allow-Headers": "content-type, x-session-id",
	"Access-Control-Allow-Origin": "*",
};

const openDiagnostics = async (page: Page) => {
	await page.getByRole("button", { name: "Account" }).click();
	await page.getByRole("menuitem", { name: "Settings" }).click();
	await page.getByRole("button", { name: "Diagnostics" }).click();
};

const chooseLevel = async (page: Page, level: "Important" | "Full") => {
	await openDiagnostics(page);
	await page.getByRole("combobox", { name: "Log level" }).click();
	await page.getByRole("option", { name: level }).click();
	await page.getByRole("button", { name: "Save" }).click();
	await expect(page.getByRole("button", { name: "Save" })).toBeHidden();
};

const countSentRecordsAtFullLevel = async (page: Page) => {
	const uploads: Buffer[] = [];
	await page.route(UPLOAD_URL, async (route) => {
		const request = route.request();
		if (request.method() === "POST") uploads.push(request.postDataBuffer());
		await route.fulfill(
			request.method() === "OPTIONS"
				? { headers: CORS_HEADERS, status: 204 }
				: { headers: CORS_HEADERS, json: {}, status: 200 },
		);
	});

	await openDiagnostics(page);
	await page.getByRole("button", { name: "Send logs" }).click();
	await page.getByRole("button", { name: "Send", exact: true }).click();
	await page.getByRole("button", { name: "Copy and close" }).click();
	await page.getByRole("button", { name: "Close", exact: true }).click();
	await expect(page.getByRole("button", { name: "Account" })).toBeVisible();
	await page.unroute(UPLOAD_URL);

	const archive = await JSZip.loadAsync(uploads[0]);
	let count = 0;
	for (const file of Object.values(archive.files).filter((file) => file.name.startsWith("logs/"))) {
		for (const line of (await file.async("string")).split("\n"))
			if (line && JSON.parse(line).attrs?.level === "full") count++;
	}
	return count;
};

const visitCatalog = async (page: Page) => {
	await page.getByText("Levels", { exact: true }).click();
	await expect(page.getByRole("button", { exact: true, name: "First" })).toBeVisible();
	await page.getByRole("button", { name: "Home" }).click();
	await expect(page.getByRole("button", { name: "Account" })).toBeVisible();
};

homeTest.use({ files: { levels: { "doc-root.yml": "title: Levels\n", "first.md": "# First\n\nText" } } });

homeTest.describe("Log level", () => {
	homeTest("the level chosen in the settings applies without a reload", async ({ homePage }) => {
		const page = homePage.raw;
		await page.evaluate(() => {
			(window as never as { notReloaded: boolean }).notReloaded = true;
		});

		await chooseLevel(page, "Important");
		const before = await countSentRecordsAtFullLevel(page);
		await visitCatalog(page);
		const atImportant = await countSentRecordsAtFullLevel(page);

		await chooseLevel(page, "Full");
		await visitCatalog(page);
		const atFull = await countSentRecordsAtFullLevel(page);

		// A failure below the level still writes the operations around it, so the default is few records, not none.
		expect(atFull - atImportant).toBeGreaterThan(10 * Math.max(atImportant - before, 1));
		expect(await page.evaluate(() => (window as never as { notReloaded?: boolean }).notReloaded)).toBe(true);
	});
});
