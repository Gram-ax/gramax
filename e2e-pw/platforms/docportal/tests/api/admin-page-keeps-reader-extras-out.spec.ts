import { waitForHydration } from "@docportal/utils";
import { expect, test } from "@playwright/test";

/**
 * The admin page renders `ContextProviders` with the same platform as the reader ("docportal"), and only
 * `isAdmin` keeps it from loading workspace plugins and from counting the visit in the client's metrics.
 */

const pluginsRequest = "/api/workspace/assets/plugin/getAll";

test("the admin page loads no workspace plugins", async ({ page }) => {
	const requests: string[] = [];
	page.on("request", (request) => requests.push(request.url()));

	await page.goto("/admin", { waitUntil: "domcontentloaded" });
	await waitForHydration(page);
	await page.waitForLoadState("networkidle");

	expect(requests.filter((url) => url.includes(pluginsRequest))).toEqual([]);
});

test("the reader page asks for the workspace plugins", async ({ page }) => {
	const requested = page.waitForRequest((request) => request.url().includes(pluginsRequest));

	await page.goto("/", { waitUntil: "domcontentloaded" });

	await requested;
});
