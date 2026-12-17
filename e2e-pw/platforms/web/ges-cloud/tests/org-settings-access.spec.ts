import { expect, type Page, type Response } from "@playwright/test";
import { REMOTE_LIST } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import { type PreparedCatalog, catalogAccessTest as test } from "../fixtures/catalogAccess.fixture";
import { GesCloudBillingPom } from "../pom/billing.pom";
import { GesCloudOrgSettingsPom, type OrgSettingsTab } from "../pom/orgSettings.pom";
import { catalogAccessOf, saveCatalogAccess, workspaceEditors } from "../utils/catalogAccess";
import { seedSubscription, useSeedSession } from "../utils/runDatabase";

const API = "/enterprise-cloud/organization";
const SUBSCRIPTION = `${API}/billing/subscription`;

const SETTINGS_READS = [
	`${API}/get`,
	`${API}/members/get`,
	SUBSCRIPTION,
	`${API}/repositories/get`,
	`${API}/billing/legal-entity/invoices/get`,
	`${API}/access-tokens/get`,
	`${API}/repositories/available`,
	`${API}/repositories/branches?resourceId=any&search=`,
];
const ADMIN_TABS: OrgSettingsTab[] = ["Organization", "Catalogs", "Users", "Billing", "Access tokens"];

type Request = { method: "POST" | "PUT"; body?: unknown };

const statusOf = (page: Page, path: string, { method, body }: Partial<Request> = {}): Promise<number> =>
	page.evaluate(
		async ({ path, method, body }) => {
			const response = await fetch(path, {
				method,
				headers: { "Content-Type": "application/json" },
				body: body === undefined ? undefined : JSON.stringify(body),
			});
			return response.status;
		},
		{ path, method, body },
	);

const readText = (page: Page, path: string): Promise<string> =>
	page.evaluate(async (path) => (await fetch(path)).text(), path);

const expectReadsRefused = async (page: Page) => {
	for (const path of SETTINGS_READS) expect(await statusOf(page, path), path).toBe(404);
};

const membersOf = async (owner: Page): Promise<{ email: string; isAdmin?: boolean }[]> =>
	JSON.parse(await readText(owner, `${API}/members/get`)).members;

/** What the page tries on an existing member, `target`, and on a catalog that member has no access to. */
type RefusedChanges = { target: string; catalog: PreparedCatalog; deleteStatus: 403 | 404 };

const expectChangesRefused = async (page: Page, owner: Page, { target, catalog, deleteStatus }: RefusedChanges) => {
	const editors = await workspaceEditors(owner);
	const catalogAccess = await catalogAccessOf(owner, catalog.repository);
	const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	const name = `refused-${suffix}`;
	const email = `refused-${suffix}@example.com`;
	const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
	const invite = { email, workspaceRole: "reader", membershipRole: "member", aiAgentAccess: false, resources: [] };

	expect(await statusOf(page, `${API}/edit`, { method: "PUT", body: { organization: { name } } })).toBe(404);
	expect(await statusOf(page, `${API}/members/invite`, { method: "POST", body: invite })).toBe(404);
	expect(await statusOf(page, `${API}/access-tokens/create`, { method: "POST", body: { name, expiresAt } })).toBe(
		404,
	);
	const promotion = { target: { type: "user", email: target }, role: "editor", setAdmin: true };
	expect(await statusOf(page, `${API}/members/update`, { method: "POST", body: promotion })).toBe(404);
	expect(await statusOf(page, `${API}/members/exclude`, { method: "POST", body: { emails: [target] } })).toBe(404);
	expect(await saveCatalogAccess(page, catalog.repository, [{ email: target, role: "catalogOwner" }])).toBe(404);
	const deletion = { resourceIds: [catalog.repository] };
	expect(await statusOf(page, `${API}/repositories/delete`, { method: "POST", body: deletion })).toBe(deleteStatus);

	expect(await readText(owner, `${API}/get`)).not.toContain(name);
	expect(await readText(owner, `${API}/members/get`)).not.toContain(email);
	expect(await readText(owner, `${API}/access-tokens/get`)).not.toContain(name);
	expect((await membersOf(owner)).find(({ email }) => email === target)).toMatchObject({ isAdmin: false });
	expect(await workspaceEditors(owner)).toEqual(editors);
	expect(await catalogAccessOf(owner, catalog.repository)).toEqual(catalogAccess);
};

const cancelScheduledAt = async (owner: Page): Promise<string | null> =>
	JSON.parse(await readText(owner, SUBSCRIPTION)).cancelScheduledAt ?? null;

const openAccountMenu = async (page: Page) => {
	const account = page.getByRole("button", { name: "Account" });
	await expect(account).toBeVisible({ timeout: REMOTE_LIST });
	await account.click();
	return page.getByRole("menuitem", { name: "Organization settings" });
};

const expectSettingsClosedToMember = async (page: Page) => {
	const settingsItem = await openAccountMenu(page);
	// The item is disabled while the organizations load as well: only the reason tells the two apart.
	await expect(async () => {
		await settingsItem.hover();
		await expect(
			page.getByRole("tooltip", {
				name: "Only the organization owner or admin can edit the organization settings",
			}),
		).toBeVisible({ timeout: 1000 });
	}).toPass({ timeout: REMOTE_LIST });
	await expect(settingsItem).toBeDisabled();

	await settingsItem.click({ force: true });

	await expect(page.getByRole("dialog", { name: "Organization settings" })).toHaveCount(0);
};

const organizationUrl = (organizationId: string) => `https://${organizationId}.gramax.com/`;

test.describe("GES Cloud organization settings, access", () => {
	test.describe.configure({ mode: "default" });

	for (const { role, options } of [
		{ role: "a reader", options: {} },
		{ role: "an editor", options: { editor: true } },
	]) {
		test.describe(`for ${role}`, () => {
			test("keeps the settings closed and says why", async ({ createMember, seedAccount }) => {
				const { email, page } = await createMember({ active: true, ...options });
				await useSeedSession(page.context(), seedAccount, email);
				await gotoWhenReady(page, organizationUrl(seedAccount.organizationId));

				await expectSettingsClosedToMember(page);
			});

			test("refuses to read the settings of any tab", async ({ createMember, seedAccount }) => {
				const { email, page } = await createMember({ active: true, ...options });
				await useSeedSession(page.context(), seedAccount, email);
				await gotoWhenReady(page, organizationUrl(seedAccount.organizationId));

				await expectReadsRefused(page);
			});

			test("refuses to change the settings, its own rights and catalog accesses", async ({
				createMember,
				member,
				seedAccount,
				catalogs: [catalog],
			}) => {
				const { email, page } = await createMember({ active: true, ...options });
				await useSeedSession(page.context(), seedAccount, email);
				await gotoWhenReady(page, organizationUrl(seedAccount.organizationId));

				await expectChangesRefused(page, member.page, { target: email, catalog, deleteStatus: 403 });
			});
		});
	}

	test.describe("for a visitor who is not signed in", () => {
		test("refuses to read and change the settings", async ({
			page,
			member,
			seedAccount,
			createMember,
			catalogs: [catalog],
		}) => {
			const { email } = await createMember({ active: true });
			// The refusal itself puts the page on the organization's host, without the redirect to the sign-in.
			const refusal = await page.goto(`${organizationUrl(seedAccount.organizationId)}${API.slice(1)}/get`);
			expect(refusal?.status()).toBe(404);

			await expectReadsRefused(page);
			await expectChangesRefused(page, member.page, { target: email, catalog, deleteStatus: 404 });
		});
	});

	test.describe("when the rights change", () => {
		test("opens the settings to a member who became an admin", async ({ createMember, settings, seedAccount }) => {
			const { email, page } = await createMember({ active: true });
			await useSeedSession(page.context(), seedAccount, email);
			await gotoWhenReady(page, organizationUrl(seedAccount.organizationId));
			await expectSettingsClosedToMember(page);

			await settings.editMember(email);
			await settings.editEditorSwitch.check();
			await settings.editAdminSwitch.check();
			await settings.saveMember();
			await page.reload();

			await new GesCloudOrgSettingsPom(page).open();
		});

		test("closes the settings to an admin who lost the rights", async ({ createMember, settings }) => {
			const { email, page } = await createMember({ active: true, editor: true, admin: true });
			expect(await statusOf(page, `${API}/get`)).toBe(200);

			await settings.editMember(email);
			await settings.editAdminSwitch.uncheck();
			await settings.saveMember();

			await expectReadsRefused(page);
			await page.reload();
			await expectSettingsClosedToMember(page);
		});

		test("refuses the settings to an admin who was removed", async ({ createMember, settings }) => {
			const { email, page } = await createMember({ active: true, editor: true, admin: true });
			expect(await statusOf(page, `${API}/get`)).toBe(200);

			await settings.selectMembers([email]);
			await settings.openDelete();
			await settings.confirmDelete();

			await expectReadsRefused(page);
		});
	});

	test.describe("for an admin", () => {
		// The organization is shared with the other specs, whose seat limits assume the free plan.
		test.afterEach(async ({ seedAccount }) => {
			await seedSubscription(seedAccount, { plan: "free" });
		});

		test("opens every tab of the settings", async ({ createMember }) => {
			const { page } = await createMember({ active: true, editor: true, admin: true });
			const refused: Response[] = [];
			page.on("response", (response) => {
				const { pathname } = new URL(response.url());
				if (pathname.startsWith(API) && response.status() >= 400) refused.push(response);
			});
			const settings = new GesCloudOrgSettingsPom(page);
			await settings.open();

			for (const tab of ADMIN_TABS) {
				await settings.openTab(tab);
				await expect(settings.dialog.getByRole("heading", { name: new RegExp(`^${tab}`) })).toBeVisible({
					timeout: REMOTE_LIST,
				});
			}

			expect(refused.map((response) => `${response.status()} ${response.url()}`)).toEqual([]);
		});

		test("hides what cancels or resumes the subscription", async ({ createMember, member, seedAccount }) => {
			const { page } = await createMember({ active: true, editor: true, admin: true });
			await seedSubscription(seedAccount, { plan: "paid", seats: 5, cards: 1 });
			await page.reload();
			const billing = new GesCloudBillingPom(page);
			await billing.open();

			await expect(billing.seatsInput).toBeVisible();
			await expect(billing.dialog.getByText("Visa •••• 4242", { exact: true })).toBeVisible();
			await expect(billing.cancelSubscriptionButton).toHaveCount(0);
			await expect(billing.dialog.getByRole("button", { name: "Visa •••• 4242 actions" })).toHaveCount(0);

			expect(await statusOf(member.page, `${SUBSCRIPTION}/cancel`, { method: "POST", body: {} })).toBe(200);
			await page.reload();
			await billing.open();

			await expect(billing.dialog.getByText("Auto-renewal is off")).toBeVisible();
			await expect(billing.resumeButton).toHaveCount(0);
		});

		test("refuses to cancel or resume the subscription", async ({ createMember, member, seedAccount }) => {
			const { page } = await createMember({ active: true, editor: true, admin: true });
			await seedSubscription(seedAccount, { plan: "paid", seats: 5, cards: 1 });

			expect(await statusOf(page, `${SUBSCRIPTION}/cancel`, { method: "POST", body: {} })).toBe(404);
			expect(await cancelScheduledAt(member.page)).toBeNull();

			expect(await statusOf(member.page, `${SUBSCRIPTION}/cancel`, { method: "POST", body: {} })).toBe(200);
			const scheduledAt = await cancelScheduledAt(member.page);
			expect(scheduledAt).not.toBeNull();

			expect(await statusOf(page, `${SUBSCRIPTION}/resume`, { method: "POST" })).toBe(404);
			expect(await cancelScheduledAt(member.page)).toBe(scheduledAt);
		});

		test("refuses to grant admin rights", async ({ createMember, settings }) => {
			const { page } = await createMember({ active: true, editor: true, admin: true });
			const { email } = await createMember({ active: true, editor: true });

			const status = await statusOf(page, `${API}/members/update`, {
				method: "POST",
				body: { target: { type: "user", email }, setAdmin: true },
			});
			expect(status).toBe(403);

			await settings.reload();
			await expect(settings.row(email).getByText("Admin", { exact: true })).toHaveCount(0);
		});

		test("hides organization deletion and refuses to delete the organization", async ({ createMember }) => {
			const { page } = await createMember({ active: true, editor: true, admin: true });
			const settings = new GesCloudOrgSettingsPom(page);
			await settings.open();

			await expect(settings.dialog.getByRole("button", { name: "Delete organization", exact: true })).toHaveCount(
				0,
			);
			expect(await statusOf(page, `${API}/delete`, { method: "POST" })).toBe(404);
		});
	});
});
