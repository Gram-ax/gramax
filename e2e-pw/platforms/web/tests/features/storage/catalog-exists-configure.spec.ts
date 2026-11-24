import { expect, type Locator, type Route } from "@playwright/test";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import { setStorage } from "@web/utils";

/**
 * «Such a catalog already exists» offers «Configure catalog», which opens the catalog settings to pick another
 * name. The settings opened underneath the error dialog that asked for them: every click on the form landed on
 * the error instead (https://github.com/Gram-ax/gramax/issues/1003).
 *
 * The storage is a fake GitLab answered by `page.route`: the web app talks to the GitLab API from the browser,
 * and a project that answers with an id is exactly what makes connecting a storage refuse the name.
 */

const DOMAIN = "gitlab.e2e.test";
const GROUP = "e2e-group";
const CATALOG = "exists-catalog";

test.use({
	startUrl: `/-/-/-/-/${CATALOG}/article`,
	files: {
		[CATALOG]: {
			".doc-root.yaml": `title: ${CATALOG}\nsyntax: xml\n`,
			"article.md": "---\ntitle: Article\n---\n\nText.\n",
		},
	},
});

const json = (route: Route, body: unknown) =>
	route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

test("Configure catalog opens the settings above the error that asked for them", async ({
	catalogPage,
	sharedPage,
}) => {
	await sharedPage.route(`https://${DOMAIN}/api/v4/**`, (route) => {
		const path = new URL(route.request().url()).pathname.replace("/api/v4/", "");
		if (path === "user") return json(route, { id: 1, username: "e2e", name: "e2e", email: "e2e@gram.ax" });
		if (path === "groups") return json(route, [{ full_path: GROUP }]);
		// Any project the form asks about exists — the name is taken.
		if (path.startsWith("projects/")) return json(route, { id: 1, default_branch: "master" });
		return json(route, []);
	});

	await setStorage(sharedPage, {
		sourceType: "GitLab",
		domain: DOMAIN,
		protocol: "https",
		token: "e2e-token",
		userName: "e2e",
		userEmail: "e2e@gram.ax",
		gitServerUsername: "git",
	} as Parameters<typeof setStorage>[1]);
	// A reload, so the app picks the storage up: the fixture already stands on the catalog.
	await sharedPage.reload();
	await catalogPage.waitForLoad();

	await catalogPage.git().connectStorage({ group: GROUP, storage: DOMAIN });
	await expect(catalogPage.modal.getByText("Such a catalog already exists")).toBeVisible();

	await sharedPage.getByRole("button", { name: "Configure catalog" }).click();

	const settings = sharedPage.getByRole("dialog").filter({ hasText: "Catalog Settings" });
	await expect(settings).toBeVisible();
	expect(await isOnTop(settings)).toBe(true);
});

/** Whatever sits on top at the middle of an element is what a click there reaches. */
const isOnTop = (target: Locator) =>
	target.evaluate((element) => {
		const box = element.getBoundingClientRect();
		const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
		return !!hit && element.contains(hit);
	});
