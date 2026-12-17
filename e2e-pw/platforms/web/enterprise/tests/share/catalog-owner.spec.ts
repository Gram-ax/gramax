import { expect, type Locator, type Page, type Request, type Route } from "@playwright/test";
import { dump, load } from "js-yaml";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import {
	readConfigFile,
	reloadGesConfig,
	snapshotResourceConfig,
	withStandConfigLock,
	writeConfigFile,
} from "../../utils/standConfig";
import {
	expectShareStatus,
	isResourceConfigRequest,
	openCatalog,
	openShare,
	saveInvitationsButton,
	shareButton,
} from "./share";

const CATALOG = "catalog-owner";
const RESOURCE_ID = `gramax-test/${CATALOG}`;
/** A member of a Gramax group with no editor license: a catalog owner gives such a person the reader role. */
const READER = "viewer1@example.com";
/** Names the stand's SSO gives its users (`scripts/enterprise/test-e2e/test-auth-users.json`); GES keeps emails only. */
const OWNER_NAME = "Catalog Owner";
const WORKSPACE_OWNER_NAME = "Workspace Owner";
/** In no Gramax group, so only the SSO search finds them, and under the name SSO gives. */
const SSO_USER = { name: "Reader", email: "reader@test.com" };

const catalogConfig = () => readConfigFile(`repositories/${RESOURCE_ID}.yaml`);

/** Adds the reader to the access as a draft: the popover lists them as not sent until the invitation goes out. */
const draftReader = async (popover: Locator) => {
	const invite = popover.getByPlaceholder("Group, user or email");
	await invite.fill(READER);
	await expect(popover.getByRole("button", { name: new RegExp(READER.replaceAll(".", "\\.")) })).toBeVisible();
	await invite.press("Enter");
	await expect(popover.getByText("Not sent", { exact: true })).toBeVisible();
};

const TESTERS_ROLE = "Role of Тестировщики";

/** GES saves every change of the catalog's access here. */
const isAccessSaveRequest = (url: string) => new URL(url).pathname.endsWith("/enterprise/config/access/set");

/** Gives the workspace group «Тестировщики» the reader role and waits until GES has it. */
const addTesters = async (popover: Locator) => {
	await popover.getByPlaceholder("Group, user or email").fill("Тестиров");
	await popover.getByRole("button", { name: /Тестировщики/ }).click();
	await saveInvitationsButton(popover).click();
	await expect(popover.getByText("Not sent", { exact: true })).toHaveCount(0);
	await expect
		.poll(catalogConfig, { message: "GES writes the group into the catalog's config" })
		.toContain("testers");
	await expect(popover.getByRole("combobox", { name: TESTERS_ROLE })).toHaveText("Reader");
};

const chooseRowRole = async (popover: Locator, row: string, role: string) => {
	await popover.getByRole("combobox", { name: row }).click();
	await popover
		.page()
		.getByRole("option", { name: new RegExp(`^${role}`) })
		.click();
};

const pendingAccessChanges = (page: Page) =>
	page.getByRole("alertdialog", { name: /^(?:Invitations not sent|Changes not saved)$/ });

/** Runs a test that makes GES write the catalog's config, and puts the config back after it. */
const withCatalogConfigRestored = (run: () => Promise<void>) =>
	// Another worker's restore of the same file would take back what this test grants.
	withStandConfigLock(async () => {
		const restore = await snapshotResourceConfig(RESOURCE_ID);
		try {
			await run();
		} finally {
			await restore();
		}
	});

test.use({ role: "catalogOwner" });

test.describe("Sharing a GES catalog by its owner", () => {
	test("gives a member without an editor license the reader role and keeps it after a reload", async ({
		sharedPage,
	}) => {
		test.setTimeout(6 * 60_000);
		await withCatalogConfigRestored(async () => {
			await openCatalog(sharedPage, CATALOG);
			await expectShareStatus(sharedPage, "Access closed");

			let popover = await openShare(sharedPage);
			await expect(saveInvitationsButton(popover)).toHaveCount(0);
			await draftReader(popover);
			await expect(saveInvitationsButton(popover)).toBeVisible();
			await saveInvitationsButton(popover).click();
			await expect(popover.getByText("Not sent", { exact: true })).toHaveCount(0);
			await expect(saveInvitationsButton(popover)).toHaveCount(0);
			await expect
				.poll(catalogConfig, { message: "GES writes the new reader into the catalog's config" })
				.toContain(READER);
			expect(await catalogConfig(), "GES stores the invited person as an email and a role").not.toContain(
				"isAdministrator",
			);

			await sharedPage.keyboard.press("Escape");
			await sharedPage.reload();
			await expectShareStatus(sharedPage, "Restricted access");
			popover = await openShare(sharedPage);
			// The list also holds the stand's workspace owners, so its size is the stand's business.
			await expect(popover.getByText("Users with access", { exact: true })).toBeVisible();
			await expect(popover.getByText(READER, { exact: true })).toBeVisible();
			await expect(popover.getByText("Not sent", { exact: true })).toHaveCount(0);
			await sharedPage.keyboard.press("Escape");
		});
	});

	test("drops a drafted access change when the owner closes the popover with Esc and declines it", async ({
		sharedPage,
	}) => {
		test.setTimeout(6 * 60_000);
		await withCatalogConfigRestored(async () => {
			await openCatalog(sharedPage, CATALOG);
			let popover = await openShare(sharedPage);
			await draftReader(popover);

			await sharedPage.keyboard.press("Escape");
			await expect(pendingAccessChanges(sharedPage)).toBeVisible();
			await pendingAccessChanges(sharedPage)
				.getByRole("button", { name: /^(?:Don't send|Don't save)$/ })
				.click();
			await expect(pendingAccessChanges(sharedPage)).toHaveCount(0);
			await expect(sharedPage.getByRole("dialog")).toHaveCount(0);

			popover = await openShare(sharedPage);
			await expect(popover.getByText(READER, { exact: true })).toHaveCount(0);
			await sharedPage.keyboard.press("Escape");
			expect(await catalogConfig(), "the declined invitation never reaches GES").not.toContain(READER);
		});
	});

	test("saves a drafted access change when the owner closes the popover with Esc and confirms it", async ({
		sharedPage,
	}) => {
		test.setTimeout(6 * 60_000);
		await withCatalogConfigRestored(async () => {
			await openCatalog(sharedPage, CATALOG);
			let popover = await openShare(sharedPage);
			await draftReader(popover);

			await sharedPage.keyboard.press("Escape");
			await expect(pendingAccessChanges(sharedPage)).toBeVisible();
			await pendingAccessChanges(sharedPage)
				.getByRole("button", { name: /^(?:Send|Save)$/ })
				.click();
			await expect(pendingAccessChanges(sharedPage)).toHaveCount(0);
			await expect(sharedPage.getByRole("dialog")).toHaveCount(0);
			await expect
				.poll(catalogConfig, { message: "GES writes the sent invitation into the catalog's config" })
				.toContain(READER);

			popover = await openShare(sharedPage);
			await expect(popover.getByText(READER, { exact: true })).toBeVisible();
			await expect(popover.getByText("Not sent", { exact: true })).toHaveCount(0);
			await sharedPage.keyboard.press("Escape");
		});
	});

	test("shows the names SSO gives the people in the access list", async ({ sharedPage }) => {
		await openCatalog(sharedPage, CATALOG);
		const popover = await openShare(sharedPage);
		await expect(popover.getByText(OWNER_NAME, { exact: true })).toBeVisible();
		await expect(popover.getByText(WORKSPACE_OWNER_NAME, { exact: true })).toBeVisible();
		await expect(popover.getByRole("button", { name: "Workspace user settings", exact: true })).toHaveCount(0);
		await sharedPage.keyboard.press("Escape");
	});

	test("finds a person outside the Gramax groups through SSO by name", async ({ sharedPage }) => {
		test.setTimeout(6 * 60_000);
		// Other specs put this person into a Gramax group for a while; under the lock they are in none.
		await withStandConfigLock(async () => {
			await openCatalog(sharedPage, CATALOG);
			const popover = await openShare(sharedPage);
			const invite = popover.getByPlaceholder("Group, user or email");
			await invite.fill(SSO_USER.name);
			const found = popover.getByRole("button", { name: new RegExp(SSO_USER.email.replaceAll(".", "\\.")) });
			await expect(found.getByText(SSO_USER.name, { exact: true })).toBeVisible();

			// The first Esc only clears the search.
			await invite.press("Escape");
			await sharedPage.keyboard.press("Escape");
		});
	});

	test("gives a workspace group the reader role and keeps it after a reload", async ({ sharedPage }) => {
		test.setTimeout(6 * 60_000);
		await withCatalogConfigRestored(async () => {
			await openCatalog(sharedPage, CATALOG);
			let popover = await openShare(sharedPage);
			await popover.getByPlaceholder("Group, user or email").fill("Тестиров");
			await popover.getByRole("button", { name: /Тестировщики/ }).click();
			await expect(popover.getByText("Not sent", { exact: true })).toBeVisible();
			await saveInvitationsButton(popover).click();
			await expect
				.poll(catalogConfig, { message: "GES writes the group into the catalog's config" })
				.toContain("testers");

			await sharedPage.keyboard.press("Escape");
			await sharedPage.reload();
			popover = await openShare(sharedPage);
			await expect(popover.getByText("Тестировщики", { exact: true })).toBeVisible();
			await sharedPage.keyboard.press("Escape");
		});
	});

	test("adds an external reader by email", async ({ sharedPage }) => {
		test.setTimeout(6 * 60_000);
		const email = `e2e-guest-${Date.now()}@partner.example`;
		await withCatalogConfigRestored(async () => {
			await openCatalog(sharedPage, CATALOG);
			let popover = await openShare(sharedPage);
			const search = popover.getByPlaceholder("Group, user or email");
			await search.fill(email);
			await expect(popover.getByRole("button", { name: /Add external reader/ })).toBeVisible();
			await search.press("Enter");
			await saveInvitationsButton(popover).click();
			await expect
				.poll(catalogConfig, { message: "GES writes the external reader into the catalog's config" })
				.toContain(email);

			await sharedPage.keyboard.press("Escape");
			await sharedPage.reload();
			popover = await openShare(sharedPage);
			await expect(popover.getByText(email, { exact: true })).toBeVisible();
			await sharedPage.keyboard.press("Escape");
		});
	});

	test("sends a group, a person and an external reader drafted together in one save GES writes in full", async ({
		sharedPage,
	}) => {
		test.setTimeout(6 * 60_000);
		const guest = `e2e-guest-${Date.now()}@partner.example`;
		const saves: string[] = [];
		const countSave = (request: Request) => isAccessSaveRequest(request.url()) && saves.push(request.url());
		await withCatalogConfigRestored(async () => {
			const config = load(await catalogConfig()) as { access: { reader?: { users: { value: string }[] } } };
			const { reader } = config.access;
			config.access.reader = { ...reader, users: [...(reader?.users ?? []), { value: SSO_USER.email }] };
			await writeConfigFile(`repositories/${RESOURCE_ID}.yaml`, dump(config));
			await reloadGesConfig();

			await openCatalog(sharedPage, CATALOG);
			const popover = await openShare(sharedPage);
			const search = popover.getByPlaceholder("Group, user or email");
			const savedReader = popover.getByRole("combobox", { name: `Role of ${SSO_USER.email}`, exact: true });
			await expect(savedReader).toBeVisible();

			await search.fill("Тестиров");
			await popover.getByRole("button", { name: /Тестировщики/ }).click();
			await search.fill(READER);
			await expect(
				popover.getByRole("button", { name: new RegExp(READER.replaceAll(".", "\\.")) }),
			).toBeVisible();
			await search.press("Enter");
			await search.fill(guest);
			await expect(popover.getByRole("button", { name: /Add external reader/ })).toBeVisible();
			await search.press("Enter");
			await expect(popover.getByText("Not sent", { exact: true })).toHaveCount(3);

			const draftReader = popover.getByRole("combobox", { name: `Role of ${READER}`, exact: true });
			const readerRoles = draftReader.or(savedReader);
			await expect(readerRoles).toHaveCount(2);
			await expect(readerRoles.first(), "the draft is above the saved reader").toHaveAccessibleName(
				`Role of ${READER}`,
			);

			sharedPage.on("request", countSave);
			try {
				await saveInvitationsButton(popover).click();
				await expect(popover.getByText("Not sent", { exact: true })).toHaveCount(0);
			} finally {
				sharedPage.off("request", countSave);
			}
			expect(saves, "the three drafts go to GES in one save").toHaveLength(1);
			const missingFromConfig = async () => {
				const config = await catalogConfig();
				return ["testers", READER, guest].filter((entry) => !config.includes(entry));
			};
			await expect
				.poll(missingFromConfig, { message: "GES writes the group, the person and the external reader" })
				.toEqual([]);
			await sharedPage.keyboard.press("Escape");
		});
	});

	test("changes a group's role at once and keeps it after a reload", async ({ sharedPage }) => {
		test.setTimeout(6 * 60_000);
		await withCatalogConfigRestored(async () => {
			await openCatalog(sharedPage, CATALOG);
			let popover = await openShare(sharedPage);
			await addTesters(popover);

			const saved = sharedPage.waitForResponse((response) => isAccessSaveRequest(response.url()));
			await chooseRowRole(popover, TESTERS_ROLE, "Editor");
			expect((await saved).ok(), "GES saves the group's new role").toBe(true);
			await expect(popover.getByRole("combobox", { name: TESTERS_ROLE })).toBeEnabled();

			await sharedPage.keyboard.press("Escape");
			await sharedPage.reload();
			popover = await openShare(sharedPage);
			await expect(popover.getByRole("combobox", { name: TESTERS_ROLE })).toHaveText("Editor");
			await sharedPage.keyboard.press("Escape");
		});
	});

	test("reports a role change GES fails to save and keeps the role the row had", async ({ sharedPage }) => {
		test.setTimeout(6 * 60_000);
		const isSave = (url: URL) => isAccessSaveRequest(url.href);
		const failSave = (route: Route) => route.fulfill({ status: 500, body: "Internal server error" });
		await withCatalogConfigRestored(async () => {
			await openCatalog(sharedPage, CATALOG);
			const popover = await openShare(sharedPage);
			await addTesters(popover);

			await sharedPage.route(isSave, failSave);
			try {
				await chooseRowRole(popover, TESTERS_ROLE, "Editor");
				await expect(sharedPage.getByText("Failed to save access changes.", { exact: true })).toBeVisible();
				await expect(popover.getByRole("combobox", { name: TESTERS_ROLE })).toBeEnabled();
				await expect(popover.getByRole("combobox", { name: TESTERS_ROLE })).toHaveText("Reader");
			} finally {
				// The page is the worker's: a route left behind would fail the next test's saves too.
				await sharedPage.unroute(isSave, failSave);
			}
			await sharedPage.keyboard.press("Escape");
		});
	});

	test("keeps the main branch protection and a reviewer's branches, which the popover does not show", async ({
		sharedPage,
	}) => {
		test.setTimeout(6 * 60_000);
		await withCatalogConfigRestored(async () => {
			// What the workspace settings set and the popover has no control for.
			await writeConfigFile(
				`repositories/${RESOURCE_ID}.yaml`,
				[
					"mainBranch: master",
					"mainBranchProtected: true",
					"access:",
					"  catalogOwner:",
					"    users:",
					"      - value: catalog-owner@test.com",
					"    gxGroups: []",
					"  reviewer:",
					"    users:",
					"      - value: reviewer@test.com",
					"        props:",
					"          branches:",
					"            - e2e/review",
					"    gxGroups: []",
					"",
				].join("\n"),
			);
			await reloadGesConfig();

			await openCatalog(sharedPage, CATALOG);
			const popover = await openShare(sharedPage);
			await addTesters(popover);

			const config = await catalogConfig();
			expect(config, "the main branch stays").toContain("mainBranch: master");
			expect(config, "its protection stays").toContain("mainBranchProtected: true");
			expect(config, "the reviewer keeps the branches").toMatch(
				/reviewer:[\s\S]*reviewer@test\.com[\s\S]*branches:\s*- e2e\/review/,
			);
			await sharedPage.keyboard.press("Escape");
		});
	});

	test("tells the owner the access is unknown when GES fails to give it", async ({ sharedPage }) => {
		const isAccessRequest = (url: URL) => isResourceConfigRequest(url.href);
		const failAccess = (route: Route) => route.fulfill({ status: 500, body: "Internal server error" });
		await sharedPage.route(isAccessRequest, failAccess);
		try {
			await openCatalog(sharedPage, CATALOG);
			await shareButton(sharedPage).hover();
			const tooltip = sharedPage.getByRole("tooltip");
			await expect(tooltip).toContainText("Catalog access");
			await expect(tooltip).toContainText("Could not determine who has access to the catalog.");

			const popover = await openShare(sharedPage);
			const alert = popover.getByRole("alert");
			await expect(alert).toContainText("Could not load catalog access information.");
			await expect(alert.getByRole("button", { name: "Retry" })).toBeVisible();
			await sharedPage.keyboard.press("Escape");
		} finally {
			// The page is the worker's: a route left behind would fail the next test's GES requests too.
			await sharedPage.unroute(isAccessRequest, failAccess);
		}
	});
});
