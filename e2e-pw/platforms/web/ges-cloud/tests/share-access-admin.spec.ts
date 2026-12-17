import { expect, type Locator, type Page } from "@playwright/test";
import { CATALOG_OPEN, REMOTE_LIST } from "@utils/budgets";
import type { GesCloudSeedConfig } from "../../../../scripts/ges-cloud-seed-config";
import { type PreparedCatalog, catalogAccessTest as test } from "../fixtures/catalogAccess.fixture";
import { skipAgentChatAutoOpen } from "../fixtures/gesCloud.fixture";
import { catalogAccessOf, saveCatalogAccess, workspaceEditors } from "../utils/catalogAccess";
import { loadAndOpenCatalog } from "../utils/catalogCard";
import { waitForInviteUrl } from "../utils/mailpit";
import { signInAs } from "../utils/seedAccount";

const newEmail = (label: string) =>
	`share-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;

const editorSeats = (page: Page): Promise<{ count: number; editors: string[] }> =>
	page.evaluate(async () => {
		const response = await fetch("/enterprise-cloud/organization/repositories/get");
		if (!response.ok) throw new Error(`repositories/get: ${response.status}`);
		return (await response.json()).editors;
	});

const inviteEditor = (page: Page, email: string): Promise<number> =>
	page.evaluate(async (email) => {
		const response = await fetch("/enterprise-cloud/organization/members/invite", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				email,
				workspaceRole: "editor",
				membershipRole: "member",
				aiAgentAccess: false,
				resources: [],
			}),
		});
		return response.status;
	}, email);

const INVITE_PATH = "/enterprise-cloud/organization/members/invite";

/** Signs `email` (the organization owner by default) in and opens the catalog on its only article. */
const loadCatalog = async (
	page: Page,
	account: GesCloudSeedConfig,
	catalog: PreparedCatalog,
	email = account.email,
) => {
	await skipAgentChatAutoOpen(page.context(), email);
	await signInAs(page, account, email);
	await loadAndOpenCatalog(page, catalog.title);
	await expect(page.getByRole("main")).toContainText("Prepared content.", { timeout: CATALOG_OPEN });
};

/** The catalog access in the share popover of `email` (the organization owner by default), loading the catalog. */
const openCatalogAccess = async (
	page: Page,
	account: GesCloudSeedConfig,
	catalog: PreparedCatalog,
	email = account.email,
) => {
	await loadCatalog(page, account, catalog, email);
	await page.getByRole("button", { name: "Share", exact: true }).click();
	const popover = page.getByRole("dialog");
	await expect(popover.getByPlaceholder("Invite by name or email")).toBeVisible();
	return popover;
};

const roleOption = (page: Page, role: string) => page.getByRole("option", { name: new RegExp(`^${role}`) });

const chooseInviteRole = async (page: Page, popover: Locator, role: string) => {
	await popover.getByRole("combobox", { name: "Role of invited people", exact: true }).click();
	await roleOption(page, role).click();
};

const addPerson = async (popover: Locator, email: string) => {
	const input = popover.getByPlaceholder("Invite by name or email");
	await input.fill(email);
	await input.press("Enter");
	await expect(popover.getByRole("combobox", { name: `Role of ${email}`, exact: true })).toBeVisible();
};

const accessOf = (page: Page, catalog: PreparedCatalog) => () => catalogAccessOf(page, catalog.repository);

test.describe("GES Cloud catalog access set by an organization owner", () => {
	test.describe("existing members", () => {
		test("offers a reader of the organization only the reader role and removal", async ({
			createMember,
			member,
			page,
			seedAccount,
			catalogs: [catalog],
		}) => {
			const { email } = await createMember({ active: true });
			expect(
				await saveCatalogAccess(member.page, catalog.repository, [
					{ email: member.email, role: "catalogOwner" },
					{ email, role: "reader" },
				]),
			).toBe(200);
			const popover = await openCatalogAccess(page, seedAccount, catalog);

			await popover.getByRole("combobox", { name: `Role of ${email}`, exact: true }).click();
			for (const role of ["Editor", "Catalog owner"]) {
				await expect(roleOption(page, role)).toBeDisabled();
				await expect(roleOption(page, role)).toContainText("Only for organization editors");
			}
			await expect(roleOption(page, "Reader")).toBeEnabled();
			await page.getByRole("option", { name: "Remove access", exact: true }).click();

			await expect
				.poll(accessOf(member.page, catalog), { timeout: REMOTE_LIST })
				.not.toContainEqual(expect.objectContaining({ email }));
		});

		test("makes an editor of the organization a catalog editor without taking a seat", async ({
			createMember,
			member,
			page,
			seedAccount,
			catalogs: [catalog],
		}) => {
			const { email } = await createMember({ active: true, editor: true });
			expect(
				await saveCatalogAccess(member.page, catalog.repository, [
					{ email: member.email, role: "catalogOwner" },
					{ email, role: "reader" },
				]),
			).toBe(200);
			const editorsBefore = (await workspaceEditors(member.page)).sort();
			const popover = await openCatalogAccess(page, seedAccount, catalog);

			await popover.getByRole("combobox", { name: `Role of ${email}`, exact: true }).click();
			await roleOption(page, "Editor").click();

			await expect
				.poll(accessOf(member.page, catalog), { timeout: REMOTE_LIST })
				.toContainEqual({ email, role: "editor" });
			expect((await workspaceEditors(member.page)).sort()).toEqual(editorsBefore);
		});

		test("adds a reader of the organization as a reader when Editor is chosen", async ({
			createMember,
			member,
			page,
			seedAccount,
			catalogs: [catalog],
		}) => {
			const { email } = await createMember({ active: true });
			const popover = await openCatalogAccess(page, seedAccount, catalog);

			await chooseInviteRole(page, popover, "Editor");
			await addPerson(popover, email);
			await expect(popover.getByRole("combobox", { name: `Role of ${email}`, exact: true })).toContainText(
				"Reader",
			);
			await expect(
				popover.getByText("Not an organization editor — added as a reader", { exact: true }),
			).toBeVisible();
			await popover.getByRole("button", { name: "Send invitation", exact: true }).click();

			await expect
				.poll(accessOf(member.page, catalog), { timeout: REMOTE_LIST })
				.toContainEqual({ email, role: "reader" });
			expect(await workspaceEditors(member.page)).not.toContain(email);
		});
		for (const [kind, options] of [
			["member", { active: true }],
			["invitation", {}],
		] as const) {
			test(`adds an existing ${kind} of the organization without a new invitation`, async ({
				createMember,
				member,
				page,
				seedAccount,
				catalogs: [catalog],
			}) => {
				const { email } = await createMember(options);
				const popover = await openCatalogAccess(page, seedAccount, catalog);
				const invitations: string[] = [];
				page.on("request", (request) => {
					if (new URL(request.url()).pathname === INVITE_PATH) invitations.push(request.url());
				});

				const input = popover.getByPlaceholder("Invite by name or email");
				await input.fill(email);
				await expect(
					popover.getByRole("button", { name: new RegExp(email.replace(/[.+]/g, "\\$&")) }),
				).toBeVisible();
				await expect(popover.getByText("Invite to the organization", { exact: true })).toHaveCount(0);
				await input.press("Enter");
				await expect(popover.getByRole("combobox", { name: `Role of ${email}`, exact: true })).toBeVisible();
				await popover.getByRole("button", { name: "Send invitation", exact: true }).click();

				await expect
					.poll(accessOf(member.page, catalog), { timeout: REMOTE_LIST })
					.toContainEqual({ email, role: "reader" });
				expect(invitations, "an existing person is given access without a new invitation").toEqual([]);
			});
		}
	});

	test.describe("new emails", () => {
		test("invites a new email as a reader of the organization with access to the catalog", async ({
			disposableMembers,
			member,
			page,
			seedAccount,
			catalogs: [catalog],
		}) => {
			const email = newEmail("reader");
			disposableMembers.push(email);
			const popover = await openCatalogAccess(page, seedAccount, catalog);

			await chooseInviteRole(page, popover, "Reader");
			await popover.getByPlaceholder("Invite by name or email").fill(email);
			await expect(popover.getByText("Invite to the organization", { exact: true })).toBeVisible();
			await popover.getByPlaceholder("Invite by name or email").press("Enter");
			await expect(popover.getByText("Not sent", { exact: true })).toBeVisible();
			await popover.getByRole("button", { name: "Send invitation", exact: true }).click();

			await expect
				.poll(accessOf(member.page, catalog), { timeout: REMOTE_LIST })
				.toContainEqual({ email, role: "reader" });
			expect(await workspaceEditors(member.page)).not.toContain(email);
			await waitForInviteUrl(email);
		});

		test("invites a new email as an editor of the organization by default while a seat is free", async ({
			disposableMembers,
			member,
			page,
			seedAccount,
			catalogs: [catalog],
		}) => {
			const seats = await editorSeats(member.page);
			expect(seats.count, "a free editor seat for the invitation").toBeGreaterThan(seats.editors.length);
			const email = newEmail("editor");
			disposableMembers.push(email);
			const popover = await openCatalogAccess(page, seedAccount, catalog);

			await expect(popover.getByRole("combobox", { name: "Role of invited people", exact: true })).toContainText(
				"Editor",
			);
			await addPerson(popover, email);
			await popover.getByRole("button", { name: "Send invitation", exact: true }).click();

			await expect
				.poll(accessOf(member.page, catalog), { timeout: REMOTE_LIST })
				.toContainEqual({ email, role: "editor" });
			expect(await workspaceEditors(member.page)).toContain(email);
		});

		test("invites two new emails at once, each keeping the access given before it", async ({
			disposableMembers,
			member,
			page,
			seedAccount,
			catalogs: [catalog],
		}) => {
			const seats = await editorSeats(member.page);
			expect(seats.count, "a free editor seat for the invitation").toBeGreaterThan(seats.editors.length);
			const editor = newEmail("first");
			const reader = newEmail("second");
			disposableMembers.push(editor, reader);
			const popover = await openCatalogAccess(page, seedAccount, catalog);

			await chooseInviteRole(page, popover, "Editor");
			await addPerson(popover, editor);
			await chooseInviteRole(page, popover, "Reader");
			await addPerson(popover, reader);
			await popover.getByRole("button", { name: "Send invitations", exact: true }).click();

			await expect.poll(accessOf(member.page, catalog), { timeout: REMOTE_LIST }).toEqual(
				expect.arrayContaining([
					{ email: member.email, role: "catalogOwner" },
					{ email: editor, role: "editor" },
					{ email: reader, role: "reader" },
				]),
			);
		});

		// This project runs sequentially; the invitations that fill the seats are removed by the fixture afterwards.
		test("invites a new email as a reader once the editor seats run out", async ({
			disposableMembers,
			member,
			page,
			seedAccount,
			catalogs: [catalog],
		}) => {
			const seats = await editorSeats(member.page);
			const freeSeats = seats.count - seats.editors.length;
			expect(freeSeats, "a seat limit small enough to fill").toBeLessThanOrEqual(20);
			for (let seat = 0; seat < freeSeats; seat++) {
				const filler = newEmail("fill-seat");
				disposableMembers.push(filler);
				expect(await inviteEditor(member.page, filler)).toBe(204);
			}
			const email = newEmail("no-seat");
			disposableMembers.push(email);
			const popover = await openCatalogAccess(page, seedAccount, catalog);

			const inviteRole = popover.getByRole("combobox", { name: "Role of invited people", exact: true });
			await expect(inviteRole).toContainText("Reader");
			await inviteRole.click();
			await expect(roleOption(page, "Editor")).toBeDisabled();
			await expect(roleOption(page, "Catalog owner")).toBeDisabled();
			await expect(roleOption(page, "Editor")).toContainText(`All ${seats.count} seats are occupied`);
			await expect(page.getByRole("option", { name: "Add", exact: true })).toBeEnabled();
			await expect(
				page.getByRole("option", { name: `Add seats · ${seats.count} of ${seats.count} editors` }),
			).toBeEnabled();
			await roleOption(page, "Reader").click();
			await expect(page.getByRole("listbox")).toBeHidden();

			await addPerson(popover, email);
			const role = popover.getByRole("combobox", { name: `Role of ${email}`, exact: true });
			await expect(role).toContainText("Reader");
			await popover.getByRole("button", { name: "Send invitation", exact: true }).click();
			await expect
				.poll(accessOf(member.page, catalog), { timeout: REMOTE_LIST })
				.toContainEqual({ email, role: "reader" });
		});

		test("lets an organization admin who is not the owner invite a new email", async ({
			createMember,
			disposableMembers,
			member,
			seedAccount,
			catalogs: [catalog],
		}) => {
			const admin = await createMember({ active: true, admin: true });
			const seats = await editorSeats(member.page);
			expect(seats.count, "a free editor seat for the invitation").toBeGreaterThan(seats.editors.length);
			const email = newEmail("by-admin");
			disposableMembers.push(email);
			const popover = await openCatalogAccess(admin.page, seedAccount, catalog, admin.email);

			await chooseInviteRole(admin.page, popover, "Editor");
			await addPerson(popover, email);
			await popover.getByRole("button", { name: "Send invitation", exact: true }).click();

			await expect
				.poll(accessOf(member.page, catalog), { timeout: REMOTE_LIST })
				.toContainEqual({ email, role: "editor" });
			expect(await workspaceEditors(member.page)).toContain(email);
		});
	});
});
