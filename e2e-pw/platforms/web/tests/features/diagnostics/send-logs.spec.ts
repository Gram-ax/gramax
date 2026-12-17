import { expect, type Page, type Request } from "@playwright/test";
import { homeTest } from "@web/fixtures/home.fixture";
import JSZip from "jszip";

const UPLOAD_URL = "https://telemetry.gram.ax/upload";
const CORS_HEADERS = {
	"Access-Control-Allow-Headers": "content-type, x-session-id",
	"Access-Control-Allow-Methods": "POST, OPTIONS",
	"Access-Control-Allow-Origin": "*",
};

const stubReceiver = async (page: Page, status: number) => {
	const uploads: Request[] = [];
	await page.route(UPLOAD_URL, async (route) => {
		const request = route.request();
		if (request.method() === "OPTIONS") return route.fulfill({ headers: CORS_HEADERS, status: 204 });
		uploads.push(request);
		await route.fulfill({ headers: CORS_HEADERS, json: {}, status });
	});
	return uploads;
};

const openSendConfirmation = async (page: Page) => {
	await page.getByRole("button", { name: "Account" }).click();
	await page.getByRole("menuitem", { name: "Settings" }).click();
	await page.getByRole("button", { name: "Diagnostics" }).click();
	await page.getByRole("button", { name: "Send logs" }).click();
	await expect(page.getByRole("alertdialog", { name: "Send the logs?" })).toBeVisible();
};

homeTest.describe("Sending logs from the app settings", () => {
	homeTest("nothing leaves until the reader confirms", async ({ homePage }) => {
		const page = homePage.raw;
		const uploads = await stubReceiver(page, 200);

		await openSendConfirmation(page);
		await page.getByRole("button", { name: "Cancel" }).click();

		await expect(page.getByRole("alertdialog")).toBeHidden();
		expect(uploads).toHaveLength(0);
	});

	homeTest("a confirmed send delivers an archive and shows its code", async ({ homePage }) => {
		const page = homePage.raw;
		const uploads = await stubReceiver(page, 200);

		await openSendConfirmation(page);
		await page.getByRole("button", { name: "Send", exact: true }).click();

		await expect(page.getByRole("alertdialog", { name: "Logs sent" })).toBeVisible();
		expect(uploads).toHaveLength(1);
		const sessionId = uploads[0].headers()["x-session-id"];
		expect(sessionId).toMatch(/^[0-9abcdefghjkmnpqrstvwxyz]{8}$/);
		await expect(page.getByRole("alertdialog").getByRole("textbox")).toHaveValue(new RegExp(sessionId));

		const archive = await JSZip.loadAsync(uploads[0].postDataBuffer());
		const env = JSON.parse(await archive.file("env.json").async("string"));
		expect(env).toMatchObject({ platform: "web", sessionId });
		expect(Object.keys(archive.files).some((name) => name.startsWith("logs/"))).toBe(true);
	});

	homeTest("a receiver that refuses leads to saving the logs instead", async ({ homePage }) => {
		const page = homePage.raw;
		await stubReceiver(page, 502);

		await openSendConfirmation(page);
		await page.getByRole("button", { name: "Send", exact: true }).click();

		await expect(page.getByRole("alertdialog", { name: "Could not send the logs" })).toBeVisible();
	});
});
