import { expect, type Page } from "@playwright/test";
import { CATALOG_OPEN } from "@utils/budgets";
import { dump, load } from "js-yaml";
import { enterpriseTest } from "../fixtures/enterprise.fixture";
import {
	readConfigFile,
	reloadGesConfig,
	snapshotConfigFile,
	withStandConfigLock,
	writeConfigFile,
} from "../utils/standConfig";

/**
 * БТ-211: a group in the archive gives its members nothing, and restoring it gives back all it gave. The reader reaches
 * a catalog only through a group made for this spec; the catalog has no repository, so no other spec ever shows it.
 */
const GROUP = "e2e-groups-archive";
const GROUP_NAME = "E2E archive";
const SECOND_GROUP = "e2e-groups-archive-edit";
const SECOND_GROUP_NAME = "E2E edit target";
const CATALOG = "gramax-test/e2e-groups-archive";
const GES_ROUND_TRIP = 30_000;

const test = enterpriseTest.extend<{ standConfigLock: undefined; readerCatalogs: () => Promise<string[]> }>({
	standConfigLock: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
		async ({}, use) => withStandConfigLock(() => use(undefined)),
		// Another scenario may hold the lock for its whole six-minute budget.
		{ auto: true, timeout: 6 * 60_000 },
	],
	readerCatalogs: [
		async ({ newSession }, use) => {
			// What GES grants the reader, asked with the reader's own session.
			const reader = await newSession("reader");
			const getUser = reader.page.waitForRequest(
				(r) =>
					// Not `get-user-settings`, which the app asks for first.
					new URL(r.url()).pathname.endsWith("/enterprise/sso/get-user") &&
					/^Bearer (?!null$)/.test(r.headers().authorization ?? ""),
				{ timeout: GES_ROUND_TRIP },
			);
			await reader.signIn();
			const request = await getUser;
			const authorization = (await request.allHeaders()).authorization;
			await use(async () => {
				const res = await reader.page.request.get(request.url(), {
					headers: { authorization },
					ignoreHTTPSErrors: true,
				});
				const body = (await res.json()) as { catalogsPermissions: { resourceId: string }[] };
				return body.catalogsPermissions.map((c) => c.resourceId);
			});
		},
		{ timeout: CATALOG_OPEN },
	],
});

test.use({ role: "workspaceOwner" });

const openGroups = async (page: Page) => {
	const switcher = page.getByTestId("switch-workspace");
	const workspace = (await switcher.innerText()).trim();
	const admin = page
		.getByRole("dialog")
		.filter({ has: page.getByRole("button", { name: "User groups", exact: true }) });
	const sharedMaterialsError = page.getByRole("alertdialog", {
		name: "Failed to load shared materials",
		exact: true,
	});
	await expect(async () => {
		if (await sharedMaterialsError.isVisible()) {
			await sharedMaterialsError.getByRole("button", { name: "Close", exact: true }).click({ timeout: 5000 });
		}
		if (await admin.isVisible()) return;
		// An open dialog puts its overlay over the switcher, and a click under it waits out the whole attempt. Its own
		// dialog may still be loading: give it a moment. Any other one is closed.
		if (await page.getByRole("dialog").first().isVisible()) {
			await expect(admin)
				.toBeVisible({ timeout: 2000 })
				.catch(() => page.keyboard.press("Escape"));
			if (await admin.isVisible()) return;
		}
		if (!(await page.getByRole("menu").isVisible())) await switcher.click({ timeout: 5000 });
		await page.getByRole("menuitem", { name: workspace }).getByRole("button").click({ timeout: 5000 });
		await expect(admin).toBeVisible({ timeout: 5000 });
	}).toPass({ timeout: GES_ROUND_TRIP });
	await admin.getByRole("button", { name: "User groups", exact: true }).click();
	return admin;
};

test("an archived group gives no access until it is restored", async ({ sharedPage, readerCatalogs }) => {
	const restoreGroups = await snapshotConfigFile("groups.yaml");
	const restoreCatalog = await snapshotConfigFile(`repositories/${CATALOG}.yaml`);
	try {
		const config = load(await readConfigFile("groups.yaml")) as { groups: Record<string, unknown> };
		config.groups[GROUP] = { name: GROUP_NAME, members: [{ value: "reader@test.com" }] };
		config.groups[SECOND_GROUP] = { name: SECOND_GROUP_NAME, members: [] };
		await writeConfigFile("groups.yaml", dump(config));
		await writeConfigFile(
			`repositories/${CATALOG}.yaml`,
			`mainBranch: ""\naccess:\n  reader:\n    users: []\n    gxGroups:\n      - ${GROUP}\n`,
		);
		await reloadGesConfig();

		await expect.poll(readerCatalogs, { timeout: GES_ROUND_TRIP }).toContain(CATALOG);

		const admin = await openGroups(sharedPage);
		const row = admin.getByRole("row", { name: new RegExp(GROUP_NAME) });
		await row.getByRole("checkbox").click();
		await admin.getByRole("button", { name: /Selected/ }).click();
		await sharedPage.getByRole("menuitem", { name: "Archive" }).click();
		await sharedPage.getByRole("button", { name: "Archive", exact: true }).last().click();

		await expect(row).toBeHidden({ timeout: GES_ROUND_TRIP });
		await expect.poll(readerCatalogs, { timeout: GES_ROUND_TRIP }).not.toContain(CATALOG);

		await admin.getByRole("button", { name: "Users", exact: true }).click();
		await admin
			.getByRole("row")
			.filter({ has: sharedPage.getByText("Reader", { exact: true }) })
			.getByRole("button", { name: "Edit" })
			.click();
		const userCard = sharedPage.getByRole("dialog", { name: /Edit user.*\bReader\b/ });
		await expect(userCard.getByRole("row", { name: new RegExp(GROUP_NAME) })).toContainText("Archived");
		await userCard.getByRole("button", { name: "Add", exact: true }).last().click();
		const groupPicker = sharedPage.getByRole("dialog", { name: "Add groups" });
		await groupPicker
			.getByRole("row", { name: new RegExp(SECOND_GROUP_NAME) })
			.getByRole("checkbox")
			.click();
		await groupPicker.getByRole("button", { name: /Add 1/ }).click();
		await userCard.getByRole("button", { name: "Save", exact: true }).click();
		await expect(userCard).toBeHidden({ timeout: GES_ROUND_TRIP });
		await expect.poll(readerCatalogs, { timeout: GES_ROUND_TRIP }).not.toContain(CATALOG);

		await admin.getByRole("button", { name: "User groups", exact: true }).click();

		await admin.getByRole("combobox").click();
		await sharedPage.getByRole("option", { name: "Archived" }).click();
		const archived = admin.getByRole("row", { name: new RegExp(GROUP_NAME) });
		await expect(archived).toContainText("Archived");
		await archived.getByRole("button", { name: "Restore" }).click();

		await expect(archived).toBeHidden({ timeout: GES_ROUND_TRIP });
		await expect.poll(readerCatalogs, { timeout: GES_ROUND_TRIP }).toContain(CATALOG);
		await sharedPage.keyboard.press("Escape");
	} finally {
		await restoreCatalog();
		await restoreGroups();
	}
});
