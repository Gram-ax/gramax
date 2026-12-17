import { expect, test } from "@playwright/test";
import { type DocportalServer, signIn, startDocportal } from "./docportalServer";

const ARTICLE = "/notification-demo/cards/life";
const tree = {
	"notification-demo": {
		".doc-root.yaml": "title: Notification test\nsyntax: xml\n",
		cards: { "_index.md": "---\ntitle: Cards\n---\nCards\n", "life.md": "---\ntitle: Life card\n---\nArticle\n" },
	},
};

test.describe("Notification authoring is editor-only", () => {
	test.describe.configure({ mode: "default" });
	let server: DocportalServer;
	let cookies: Awaited<ReturnType<import("@playwright/test").BrowserContext["cookies"]>>;
	test.beforeAll(async ({ browser }) => {
		const existing = process.env.GX_E2E_NOTIFICATION_PORTAL_URL;
		server = existing
			? { url: existing, root: "", secret: "", log: "", stop: async () => {} }
			: await startDocportal(tree, { FEATURES: "notifications", DOCPORTAL_FEATURES: "notifications" });
		const context = await browser.newContext({ locale: "en-US" });
		try {
			await signIn(await context.newPage(), server, ARTICLE);
			cookies = await context.cookies();
		} finally {
			await context.close();
		}
	});
	test.afterAll(async () => {
		await server?.stop();
	});
	test.beforeEach(async ({ context }) => {
		await context.addCookies(cookies);
	});
	test.use({ locale: "en-US" });

	test("a workspace owner cannot open settings or send from article, section or catalog menus", async ({ page }) => {
		for (const [path, title] of [
			[ARTICLE, "Life card"],
			["/notification-demo/cards", "Cards"],
		]) {
			await page.goto(`${server.url}${path}`);
			await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
			const item = page
				.getByRole("navigation", { name: "Catalog navigation" })
				.getByRole("listitem")
				.filter({ has: page.getByText(title, { exact: true }) });
			await item.hover();
			const trigger = item.getByRole("button", { name: "Article actions", exact: true });
			await trigger.click();
			const menu = page.getByRole("menu");
			await expect(menu).toBeVisible();
			await expect(menu.getByRole("menuitem", { name: "Configure", exact: true })).toHaveCount(0);
			await expect(menu.getByRole("menuitem", { name: "Notify", exact: true })).toHaveCount(0);
			await trigger.click();
			await expect(menu).toBeHidden();
		}
		await page.getByTestId("catalog-actions").click();
		const menu = page.getByRole("menu");
		await expect(menu).toBeVisible();
		await expect(menu.getByRole("menuitem", { name: "Configure catalog", exact: true })).toHaveCount(0);
		await expect(menu.getByRole("menuitem", { name: "Notify", exact: true })).toHaveCount(0);
	});

	test("portal commands reject authoring even for a workspace owner", async ({ context }) => {
		for (const [command, method] of [
			["subscriptions", "GET"],
			["subscriptions", "POST"],
			["broadcast/availability", "GET"],
			["broadcast/articles", "GET"],
			["broadcast/groups", "GET"],
			["broadcast/preview", "POST"],
			["broadcast/send", "POST"],
		]) {
			const response = await context.request.fetch(
				`${server.url}/api/enterprise/notifications/${command}?catalogName=notification-demo&path=notification-demo/cards/life.md&operation=save`,
				{ method, data: {} },
			);
			expect(response.status()).toBe(403);
		}
	});
});
