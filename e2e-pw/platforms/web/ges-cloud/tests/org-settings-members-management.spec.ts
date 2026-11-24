import { expect } from "@playwright/test";
import { REMOTE_LIST } from "@utils/budgets";
import { memberManagementTest as test } from "../fixtures/memberManagement.fixture";

test.describe("GES Cloud members, editing and deletion", () => {
	test.describe.configure({ mode: "default" });

	for (const kind of ["active member", "pending invitation"] as const) {
		const active = kind === "active member";

		test(`opens an ${kind} with saved roles and a read-only email`, async ({ settings, createMember }) => {
			const { email } = await createMember({ active, editor: true, aiAgentAccess: true });

			await settings.editMember(email);

			await expect(settings.editEmailInput).toHaveValue(email);
			await expect(settings.editEmailInput).toBeDisabled();
			await expect(settings.editEditorSwitch).toBeChecked();
			await expect(settings.editAdminSwitch).not.toBeChecked();
			await expect(settings.editAiSwitch).toBeChecked();
		});

		test(`grants and revokes the editor role of an ${kind}`, async ({ settings, createMember }) => {
			const { email } = await createMember({ active });
			for (const editor of [true, false]) {
				await settings.editMember(email);
				await settings.editEditorSwitch.setChecked(editor);
				await settings.saveMember();

				await settings.reload();

				await expect(settings.row(email).getByText("Editor", { exact: true })).toHaveCount(editor ? 1 : 0);
				await settings.editMember(email);
				await expect(settings.editEditorSwitch).toBeChecked({ checked: editor });
				await settings.editForm.getByRole("button", { name: "Cancel", exact: true }).click();
				await expect(settings.editForm).toBeHidden();
			}
		});

		test(`reuses a full editor seat after demoting an ${kind}`, async ({ settings, createMember }) => {
			const reader = await createMember({ active });
			const editor = await createMember({ active, editor: true });
			const seats = (await settings.seatsHeading.innerText()).match(/(\d+)\/(\d+)/);
			expect(seats).not.toBeNull();
			const maxSeats = Number(seats[2]);
			for (let used = Number(seats[1]); used < maxSeats; used++) await createMember({ editor: true });
			await expect(settings.seatsHeading).toHaveAccessibleName(`Editor seats ${maxSeats}/${maxSeats}`);

			await settings.editMember(reader.email);
			await expect(settings.editEditorSwitch).not.toBeChecked();
			await expect(settings.editEditorSwitch).toBeDisabled();
			await settings.editForm.getByRole("button", { name: "Cancel", exact: true }).click();
			await expect(settings.editForm).toBeHidden();

			await settings.editMember(editor.email);
			await expect(settings.editEditorSwitch).toBeChecked();
			await expect(settings.editEditorSwitch).toBeEnabled();
			await settings.editEditorSwitch.uncheck();
			await settings.saveMember();
			await expect(settings.row(editor.email).getByText("Editor", { exact: true })).toHaveCount(0);
			await expect(settings.seatsHeading).toHaveAccessibleName(`Editor seats ${maxSeats - 1}/${maxSeats}`);

			await settings.editMember(reader.email);
			await expect(settings.editEditorSwitch).toBeEnabled();
			await settings.editEditorSwitch.check();
			await settings.saveMember();
			await expect(settings.seatsHeading).toHaveAccessibleName(`Editor seats ${maxSeats}/${maxSeats}`);

			await settings.reload();
			await expect(settings.row(reader.email).getByText("Editor", { exact: true })).toBeVisible();
			await expect(settings.row(editor.email).getByText("Editor", { exact: true })).toHaveCount(0);
			await expect(settings.seatsHeading).toHaveAccessibleName(`Editor seats ${maxSeats}/${maxSeats}`);
		});

		test(`grants and revokes AI access of an ${kind}`, async ({ settings, createMember }) => {
			const { email } = await createMember({ active });
			for (const aiAccess of [true, false]) {
				await settings.editMember(email);
				await settings.editAiSwitch.setChecked(aiAccess);
				await settings.saveMember();

				await settings.reload();

				await settings.editMember(email);
				await expect(settings.editAiSwitch).toBeChecked({ checked: aiAccess });
				await settings.editForm.getByRole("button", { name: "Cancel", exact: true }).click();
				await expect(settings.editForm).toBeHidden();
			}
		});

		test(`lets the owner grant and revoke admin rights of an ${kind}`, async ({ settings, createMember }) => {
			const { email } = await createMember({ active });
			await settings.editMember(email);
			await expect(settings.editAdminSwitch).toBeDisabled();
			await settings.editEditorSwitch.check();
			await expect(settings.editAdminSwitch).toBeEnabled();
			await settings.editAdminSwitch.check();
			await settings.saveMember();

			await settings.reload();
			await expect(settings.row(email).getByText("Admin", { exact: true })).toBeVisible();
			await settings.editMember(email);
			await expect(settings.editAdminSwitch).toBeChecked();
			await settings.editAdminSwitch.uncheck();
			await settings.saveMember();

			await settings.reload();
			await expect(settings.row(email).getByText("Admin", { exact: true })).toHaveCount(0);
			await expect(settings.row(email).getByText("Editor", { exact: true })).toBeVisible();
		});

		test(`removes admin rights when the owner revokes editor from an ${kind}`, async ({
			settings,
			createMember,
		}) => {
			const { email } = await createMember({ active, admin: true });
			await settings.editMember(email);
			await expect(settings.editAdminSwitch).toBeChecked();

			await settings.editEditorSwitch.uncheck();

			await expect(settings.editAdminSwitch).not.toBeChecked();
			await expect(settings.editAdminSwitch).toBeDisabled();
			await settings.saveMember();
			await settings.reload();
			await expect(settings.row(email).getByText("Admin", { exact: true })).toHaveCount(0);
			await expect(settings.row(email).getByText("Editor", { exact: true })).toHaveCount(0);
		});

		test(`deletes an ${kind} and releases its editor seat`, async ({ settings, createMember }) => {
			// A remaining colleague keeps the table and its seat counter instead of the owner-only empty state.
			await createMember();
			const { email } = await createMember({ active, editor: true });
			const count = await settings.rows.count();
			const seats = (await settings.seatsHeading.innerText()).match(/(\d+)\/(\d+)/);
			expect(seats).not.toBeNull();
			const expectedSeats = `Editor seats ${Number(seats[1]) - 1}/${seats[2]}`;
			await settings.selectMembers([email]);
			await settings.openDelete();

			await settings.confirmDelete();

			await expect(settings.row(email)).toHaveCount(0);
			await expect(settings.rows).toHaveCount(count - 1);
			await expect(
				settings.dialog.getByRole("heading", { name: `Users ${count - 1}`, exact: true }),
			).toBeVisible();
			await expect(settings.seatsHeading).toHaveAccessibleName(expectedSeats);
			await expect(settings.dialog.getByRole("button", { name: /^Delete\b/ })).toHaveCount(0);
			await settings.reload();
			await expect(settings.row(email)).toHaveCount(0);
			await expect(settings.rows).toHaveCount(count - 1);
			await expect(settings.seatsHeading).toHaveAccessibleName(expectedSeats);
		});

		test(`keeps an ${kind} when deletion is cancelled`, async ({ settings, createMember }) => {
			const { email } = await createMember({ active });
			await settings.selectMembers([email]);
			await settings.openDelete();

			await settings.deleteConfirmation.getByRole("button", { name: "Cancel", exact: true }).click();

			await expect(settings.deleteConfirmation).toBeHidden();
			await expect(settings.row(email)).toBeVisible();
			await settings.reload();
			await expect(settings.row(email)).toBeVisible();
		});
	}

	test("deletes several selected records without deleting an unselected member", async ({
		settings,
		createMember,
		member,
	}) => {
		const first = await createMember();
		const second = await createMember();
		const retained = await createMember();
		await settings.selectMembers([first.email, second.email]);
		await settings.openDelete();
		await expect(settings.deleteConfirmation).toContainText("Are you sure you want to delete 2 records?");

		await settings.confirmDelete();

		await expect(settings.row(first.email)).toHaveCount(0);
		await expect(settings.row(second.email)).toHaveCount(0);
		await expect(settings.row(retained.email)).toBeVisible();
		await expect(settings.row(member.email)).toBeVisible();
		await settings.reload();
		await expect(settings.row(first.email)).toHaveCount(0);
		await expect(settings.row(second.email)).toHaveCount(0);
		await expect(settings.row(retained.email)).toBeVisible();
	});

	test("protects the owner from deletion and changes to editor and AI access", async ({
		settings,
		createMember,
		member,
	}) => {
		const invited = await createMember();
		const ownerCheckbox = settings.row(member.email).getByRole("checkbox", { name: "Select row" });
		await expect(ownerCheckbox).toBeDisabled();
		await settings.table.getByRole("checkbox", { name: "Select all", exact: true }).check();
		await expect(ownerCheckbox).not.toBeChecked();
		await expect(settings.row(invited.email).getByRole("checkbox", { name: "Select row" })).toBeChecked();

		await settings.editMember(member.email);

		await expect(settings.editEditorSwitch).toBeChecked();
		await expect(settings.editEditorSwitch).toBeDisabled();
		await expect(settings.editAiSwitch).toBeChecked();
		await expect(settings.editAiSwitch).toBeDisabled();
		await expect(settings.editAdminSwitch).not.toBeChecked();
		await expect(settings.editAdminSwitch).toBeDisabled();
	});

	for (const kind of ["active admin", "pending admin invitation"] as const) {
		test(`prevents an admin from changing roles of another ${kind}`, async ({ settings, createMember, admin }) => {
			const target = await createMember({ active: kind === "active admin", admin: true });
			const adminSettings = admin.settings;
			await adminSettings.reload();
			await adminSettings.editMember(target.email);

			await expect(adminSettings.editAdminSwitch).toBeChecked();
			await expect(adminSettings.editAdminSwitch).toBeDisabled();
			await expect(adminSettings.editEditorSwitch).toBeChecked();
			await expect(adminSettings.editEditorSwitch).toBeDisabled();
			await adminSettings.editForm.getByRole("button", { name: "Cancel", exact: true }).click();
			await expect(adminSettings.row(target.email).getByRole("checkbox", { name: "Select row" })).toBeDisabled();
			await settings.reload();
			await expect(settings.row(target.email).getByText("Admin", { exact: true })).toBeVisible();
		});
	}
});

test.describe("GES Cloud members, admin permissions", () => {
	test.describe.configure({ mode: "default" });

	for (const role of ["reader", "editor"] as const) {
		test(`lets an admin invite a ${role} without granting admin rights`, async ({
			admin,
			settings,
			disposableMembers,
		}) => {
			const email = `admin-invite-${Date.now()}-${role}@example.com`;
			disposableMembers.push(email);
			const adminSettings = admin.settings;
			await adminSettings.openInvite();
			await adminSettings.emailInput.fill(email);
			await adminSettings.editorSwitch.setChecked(role === "editor");
			const adminSwitch = adminSettings.inviteForm.getByRole("switch", { name: /^Admin / });
			await expect(adminSwitch).not.toBeChecked();
			await expect(adminSwitch).toBeDisabled();
			await adminSettings.inviteForm.getByRole("switch", { name: /^AI agent access / }).check();

			await adminSettings.submitInvite.click();

			await expect(adminSettings.inviteForm).toBeHidden({ timeout: REMOTE_LIST });
			await expect(adminSettings.row(email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
			await settings.reload();
			await settings.editMember(email);
			await expect(settings.editEditorSwitch).toBeChecked({ checked: role === "editor" });
			await expect(settings.editAdminSwitch).not.toBeChecked();
			await expect(settings.editAiSwitch).toBeChecked();
		});
	}

	for (const kind of ["active member", "pending invitation"] as const) {
		test(`lets an admin edit editor and AI access of an ${kind} without granting admin rights`, async ({
			admin,
			createMember,
			settings,
		}) => {
			const { email } = await createMember({ active: kind === "active member" });
			const adminSettings = admin.settings;
			await adminSettings.reload();
			for (const enabled of [true, false]) {
				await adminSettings.editMember(email);
				await adminSettings.editEditorSwitch.setChecked(enabled);
				await adminSettings.editAiSwitch.setChecked(enabled);
				await expect(adminSettings.editAdminSwitch).not.toBeChecked();
				await expect(adminSettings.editAdminSwitch).toBeDisabled();
				await adminSettings.saveMember();

				await settings.reload();
				await settings.editMember(email);
				await expect(settings.editEditorSwitch).toBeChecked({ checked: enabled });
				await expect(settings.editAiSwitch).toBeChecked({ checked: enabled });
				await expect(settings.editAdminSwitch).not.toBeChecked();
				await settings.editForm.getByRole("button", { name: "Cancel", exact: true }).click();
				await expect(settings.editForm).toBeHidden();
			}
		});
	}

	test("lets an admin bulk-delete ordinary members while protecting the owner and admins including invitations", async ({
		admin,
		createMember,
		settings,
		member,
	}) => {
		const activeAdmin = await createMember({ active: true, admin: true });
		const invitedAdmin = await createMember({ admin: true });
		const activeMember = await createMember({ active: true });
		const invitedMember = await createMember();
		const adminSettings = admin.settings;
		await adminSettings.reload();
		const protectedEmails = [member.email, admin.email, activeAdmin.email, invitedAdmin.email];
		for (const email of protectedEmails) {
			await expect(adminSettings.row(email).getByRole("checkbox", { name: "Select row" })).toBeDisabled();
		}

		await adminSettings.table.getByRole("checkbox", { name: "Select all", exact: true }).check();

		for (const email of protectedEmails) {
			await expect(adminSettings.row(email).getByRole("checkbox", { name: "Select row" })).not.toBeChecked();
		}
		for (const email of [activeMember.email, invitedMember.email]) {
			await expect(adminSettings.row(email).getByRole("checkbox", { name: "Select row" })).toBeChecked();
		}
		await adminSettings.openDelete();
		await expect(adminSettings.deleteConfirmation).toContainText("Are you sure you want to delete 2 records?");
		await adminSettings.confirmDelete();
		await expect(adminSettings.row(activeMember.email)).toHaveCount(0);
		await expect(adminSettings.row(invitedMember.email)).toHaveCount(0);

		await adminSettings.reload();
		await settings.reload();
		for (const view of [adminSettings, settings]) {
			await expect(view.row(activeMember.email)).toHaveCount(0);
			await expect(view.row(invitedMember.email)).toHaveCount(0);
			for (const email of protectedEmails) await expect(view.row(email)).toBeVisible();
		}
	});
});

test.describe("GES Cloud members, organization with only the owner", () => {
	test.describe.configure({ mode: "default" });

	test("shows the empty state instead of the members table", async ({ settings }) => {
		await expect(settings.onlyOwnerState).toBeVisible();
		await expect(settings.table).toHaveCount(0);
		await expect(settings.seatsHeading).toHaveCount(0);
	});

	test("invites the first colleague from the empty state", async ({ settings, disposableMembers }) => {
		const email = `first-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
		disposableMembers.push(email);

		await settings.invite(email);

		await expect(settings.onlyOwnerState).toBeHidden();
		await expect(settings.row(email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
		await settings.reload();
		await expect(settings.row(email)).toBeVisible();
	});

	test("returns to the empty state after the last colleague is deleted", async ({ settings, createMember }) => {
		const { email } = await createMember();
		await settings.selectMembers([email]);
		await settings.openDelete();

		await settings.confirmDelete();

		await expect(settings.onlyOwnerState).toBeVisible();
		await settings.reload();
		await expect(settings.onlyOwnerState).toBeVisible();
	});
});

test.describe("GES Cloud member forms, unsaved changes", () => {
	test.describe.configure({ mode: "default" });
	for (const kind of ["invitation form", "active member", "pending invitation"] as const) {
		test(`closes an unchanged ${kind} using Cancel without asking`, async ({ settings, createMember }) => {
			if (kind === "invitation form") await settings.openInvite();
			else {
				const { email } = await createMember({ active: kind === "active member" });
				await settings.editMember(email);
			}
			const form = kind === "invitation form" ? settings.inviteForm : settings.editForm;
			await form.getByRole("button", { name: "Cancel", exact: true }).click();

			await expect(form).toBeHidden();
			await expect(settings.closeConfirmation).toBeHidden();
			await expect(settings.dialog).toBeVisible();
		});

		test(`keeps edits on Cancel and discards them on Close without saving in the ${kind}`, async ({
			settings,
			createMember,
			member,
		}) => {
			let email: string;
			if (kind === "invitation form") {
				await settings.openInvite();
				email = `unsaved-${Date.now()}@example.com`;
				await settings.emailInput.fill(email);
			} else {
				({ email } = await createMember({ active: kind === "active member" }));
				await settings.editMember(email);
			}
			const form = kind === "invitation form" ? settings.inviteForm : settings.editForm;
			const aiSwitch = form.getByRole("switch", { name: /^AI agent access / });
			await aiSwitch.check();
			await member.page.keyboard.press("Escape");
			await expect(settings.closeConfirmation).toBeVisible();

			await settings.answerCloseConfirmation("Cancel");

			await expect(form).toBeVisible();
			await expect(aiSwitch).toBeChecked();
			await expect(form.getByRole("textbox", { name: "Email", exact: true })).toHaveValue(email);
			await form.getByRole("button", { name: "Cancel", exact: true }).click();
			await expect(settings.closeConfirmation).toBeVisible();

			await settings.answerCloseConfirmation("Close without saving");

			await expect(form).toBeHidden();
			if (kind === "invitation form") {
				await expect(settings.row(email)).toHaveCount(0);
				await settings.openInvite();
				await expect(settings.emailInput).toHaveValue("");
			} else {
				await settings.reload();
				await settings.editMember(email);
			}
			await expect(aiSwitch).not.toBeChecked();
		});
	}
});
