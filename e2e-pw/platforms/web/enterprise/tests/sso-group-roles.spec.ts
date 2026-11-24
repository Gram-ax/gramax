import { expect, type Page } from "@playwright/test";
import { enterpriseTest } from "../fixtures/enterprise.fixture";
import {
	readConfigFile,
	reloadGesConfig,
	snapshotConfigFile,
	withStandConfigLock,
	writeConfigFile,
} from "../utils/standConfig";
import { refreshWorkspaceConfig } from "../utils/toolsApp";

/**
 * An SSO group takes any role in the admin, and a role above Reader reaches only members with an editor license. The
 * stand has no SSO group provider, so no user is ever in an SSO group: the admin side runs on an SSO group named in
 * `groups.yaml`, and the license rule, which does not look at where a group comes from, runs on a Gramax group.
 * The catalogs have no repository, so no other spec ever shows them.
 */
const SSO_GROUP = "e2e-sso-group-roles";
const SSO_GROUP_NAME = "E2E SSO roles";
const SSO_CATALOG = "gramax-test/e2e-sso-group-roles";
// The catalogs table names a catalog without its group.
const SSO_CATALOG_NAME = "e2e-sso-group-roles";
const GX_GROUP = "e2e-sso-license";
const GX_GROUP_NAME = "E2E license";
const OPEN_CATALOG = "gramax-test/e2e-sso-license";
const CLOSED_CATALOG = "gramax-test/e2e-sso-license-closed";
const LICENSE_HINT = "Only members with an editor license can edit content.";
const LICENSE_ALERT = "Only members with an editor license can edit content in the group's catalogs.";
const GES_ROUND_TRIP = 30_000;

enterpriseTest.use({ role: "workspaceOwner" });
// A test holds the stand config lock from setup to restore, so under several workers its time includes the wait for the
// other config specs, this file's own among them.
enterpriseTest.describe.configure({ timeout: 3 * 60_000 });

const openAdminPage = async (page: Page, pageName: string) => {
	const switcher = page.getByTestId("switch-workspace");
	// Right after the reload the app has not drawn the switcher yet.
	await expect(switcher).toBeVisible({ timeout: GES_ROUND_TRIP });
	const workspace = (await switcher.innerText()).trim();
	// Another dialog may be up for a moment after the reload: the admin is the one with the page in its menu.
	const admin = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: pageName, exact: true }) });
	await expect(async () => {
		if (await admin.isVisible()) return;
		if (!(await page.getByRole("menu").isVisible())) await switcher.click();
		await page.getByRole("menuitem", { name: workspace }).getByRole("button").click();
		await expect(admin).toBeVisible({ timeout: 5000 });
	}).toPass({ timeout: GES_ROUND_TRIP });
	await admin.getByRole("button", { name: pageName, exact: true }).click();
	return admin;
};

/** An SSO group named in the config, with Reader in a catalog, so the admin lists it. */
const withSsoGroup = async (run: () => Promise<void>) => {
	await withStandConfigLock(async () => {
		const restoreGroups = await snapshotConfigFile("groups.yaml");
		const restoreCatalog = await snapshotConfigFile(`repositories/${SSO_CATALOG}.yaml`);
		const restoreWorkspace = await snapshotConfigFile("workspace-access.yaml");
		try {
			const groups = await readConfigFile("groups.yaml");
			await writeConfigFile(
				"groups.yaml",
				`${groups.trimEnd()}\nsso:\n  ${SSO_GROUP}:\n    name: ${SSO_GROUP_NAME}\n`,
			);
			await writeConfigFile(
				`repositories/${SSO_CATALOG}.yaml`,
				`mainBranch: ""\naccess:\n  reader:\n    users: []\n    ssoGroups:\n      - ${SSO_GROUP}\n`,
			);
			await reloadGesConfig();
			await run();
		} finally {
			await restoreWorkspace();
			await restoreCatalog();
			await restoreGroups();
		}
	});
};

enterpriseTest.describe("SSO group roles", () => {
	enterpriseTest(
		"an SSO group takes a role above Reader in a catalog, with a license hint on its badge",
		async ({ sharedPage }) => {
			await withSsoGroup(async () => {
				await refreshWorkspaceConfig(sharedPage);
				const admin = await openAdminPage(sharedPage, "Catalogs");
				await admin
					.getByRole("row", { name: new RegExp(`Edit ${SSO_CATALOG_NAME}$`) })
					.getByRole("button", { name: "Edit" })
					.click();
				const card = sharedPage.getByRole("dialog", { name: /Edit catalog/ });
				const row = card.getByRole("row", { name: new RegExp(SSO_GROUP_NAME) });
				await expect(row.getByRole("combobox")).toHaveText("Reader");

				await row.getByRole("combobox").click();
				await expect(sharedPage.getByRole("option", { name: "Catalog owner" })).toBeEnabled();
				await sharedPage.getByRole("option", { name: "Editor" }).click();
				await expect(row.getByRole("combobox")).toHaveText("Editor");

				await expect(sharedPage.getByRole("listbox")).toBeHidden();
				// The closing dropdown may still hold the pointer when the first hover lands, and the tooltip then never opens.
				await expect(async () => {
					await sharedPage.mouse.move(0, 0);
					await row.getByText("SSO", { exact: true }).hover();
					await expect(sharedPage.getByRole("tooltip")).toHaveText(LICENSE_HINT, { timeout: 2000 });
				}).toPass({ timeout: GES_ROUND_TRIP });

				await card.getByRole("button", { name: "Save", exact: true }).click();
				await expect(card).toBeHidden({ timeout: GES_ROUND_TRIP });
				await expect
					.poll(() => readConfigFile(`repositories/${SSO_CATALOG}.yaml`), { timeout: GES_ROUND_TRIP })
					.toMatch(new RegExp(`editor:[\\s\\S]*ssoGroups:\\s*- ${SSO_GROUP}`));
				await sharedPage.keyboard.press("Escape");
			});
		},
	);

	enterpriseTest("an SSO group becomes a space owner, with a license alert on its card", async ({ sharedPage }) => {
		await withSsoGroup(async () => {
			await refreshWorkspaceConfig(sharedPage);
			const admin = await openAdminPage(sharedPage, "User groups");
			await admin
				.getByRole("row", { name: new RegExp(SSO_GROUP_NAME) })
				.getByRole("button", { name: "Edit" })
				.click();
			const card = sharedPage.getByRole("dialog", { name: /Edit group/ });
			await expect(card.getByText(LICENSE_ALERT)).toBeVisible();

			const owner = card.getByRole("switch", { name: "Space owner" });
			await expect(owner).toBeEnabled();
			await owner.click();
			await card.getByRole("button", { name: "Save", exact: true }).click();
			await expect(card).toBeHidden({ timeout: GES_ROUND_TRIP });
			await expect
				.poll(() => readConfigFile("workspace-access.yaml"), { timeout: GES_ROUND_TRIP })
				.toMatch(new RegExp(`workspaceOwner:[\\s\\S]*ssoGroups:\\s*- ${SSO_GROUP}`));
			await sharedPage.keyboard.press("Escape");
		});
	});

	enterpriseTest("a group member without an editor license gets no more than reading", async ({ newSession }) => {
		await withStandConfigLock(async () => {
			const restoreGroups = await snapshotConfigFile("groups.yaml");
			const restoreOpen = await snapshotConfigFile(`repositories/${OPEN_CATALOG}.yaml`);
			const restoreClosed = await snapshotConfigFile(`repositories/${CLOSED_CATALOG}.yaml`);
			const restoreWorkspace = await snapshotConfigFile("workspace-access.yaml");
			try {
				const groups = await readConfigFile("groups.yaml");
				await writeConfigFile(
					"groups.yaml",
					`${groups.trimEnd()}\n  ${GX_GROUP}:\n    name: ${GX_GROUP_NAME}\n    members:\n      - value: reader@test.com\n`,
				);
				await writeConfigFile(
					`repositories/${OPEN_CATALOG}.yaml`,
					`mainBranch: ""\naccess:\n  editor:\n    users: []\n    gxGroups:\n      - ${GX_GROUP}\n`,
				);
				await writeConfigFile(
					`repositories/${CLOSED_CATALOG}.yaml`,
					`mainBranch: ""\naccess:\n  editor:\n    users:\n      - value: editor@test.com\n`,
				);
				const workspace = await readConfigFile("workspace-access.yaml");
				await writeConfigFile(
					"workspace-access.yaml",
					workspace.replace(
						/workspaceOwner:\n\s*gxGroups: \[\]/,
						`workspaceOwner:\n    gxGroups:\n      - ${GX_GROUP}`,
					),
				);
				expect(await readConfigFile("workspace-access.yaml")).toContain(`- ${GX_GROUP}`);
				await reloadGesConfig();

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
				const readerAccess = async () => {
					const res = await reader.page.request.get(request.url(), {
						headers: { authorization },
						ignoreHTTPSErrors: true,
					});
					return (await res.json()) as {
						workspacePermissions: string[];
						catalogsPermissions: { resourceId: string; permissions: string[] }[];
					};
				};
				const catalogPermissions = async (id: string) =>
					(await readerAccess()).catalogsPermissions.find((c) => c.resourceId === id)?.permissions;

				// The group's Editor role in the catalog reads it, and only reads it.
				await expect
					.poll(() => catalogPermissions(OPEN_CATALOG), { timeout: GES_ROUND_TRIP })
					.toEqual(["ReadCatalogContent"]);

				// The group's space owner role gives nothing: no admin, no catalog the reader is not let into.
				const access = await readerAccess();
				expect(access.workspacePermissions).not.toContain("ConfigureWorkspace");
				expect(access.catalogsPermissions.map((c) => c.resourceId)).not.toContain(CLOSED_CATALOG);
			} finally {
				await restoreWorkspace();
				await restoreClosed();
				await restoreOpen();
				await restoreGroups();
			}
		});
	});
});
