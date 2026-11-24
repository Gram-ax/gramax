import { expect } from "@playwright/test";
import { catalogAccessTest as test } from "../fixtures/catalogAccess.fixture";
import { GesCloudCatalogsPom } from "../pom/catalogs.pom";
import {
	catalogAccessOf,
	deleteCatalog,
	organizationRepositories,
	saveCatalogAccess,
	workspaceEditors,
} from "../utils/catalogAccess";
import { signInAs } from "../utils/seedAccount";

test.describe("GES Cloud catalog roles that need the editor role", () => {
	test.describe.configure({ mode: "default" });

	test("offers a member without the editor role only the reader role on a catalog", async ({
		createMember,
		member,
		catalogs: [catalog],
	}) => {
		const reader = await createMember({ active: true });
		const tab = new GesCloudCatalogsPom(member.page);
		await tab.reload();
		await tab.openCatalog(catalog.title);
		await tab.addUser(reader.email, "Reader");

		await tab.roleOf(reader.email).click();

		await expect(tab.roleOption("Reader")).toBeEnabled();
		await expect(tab.roleOption("Editor")).toBeDisabled();
		await expect(tab.roleOption("Catalog owner")).toBeDisabled();
		await member.page.keyboard.press("Escape");
		await tab.closeCatalogWithoutSaving();
	});

	test("refuses to make a member without the editor role a catalog's editor or owner", async ({
		createMember,
		member,
		catalogs: [catalog],
	}) => {
		const reader = await createMember({ active: true });
		const access = await catalogAccessOf(member.page, catalog.repository);

		for (const role of ["editor", "catalogOwner"] as const) {
			const status = await saveCatalogAccess(member.page, catalog.repository, [
				...access,
				{ email: reader.email, role },
			]);
			expect(status, role).toBe(400);
		}

		expect(await catalogAccessOf(member.page, catalog.repository)).toEqual(access);
	});

	test("keeps the editor role of a catalog's editor until the catalog role is taken away", async ({
		createMember,
		member,
		settings,
		catalogs: [catalog],
	}) => {
		const editor = await createMember({ active: true, editor: true });
		const owner = { email: member.email, role: "catalogOwner" as const };
		expect(
			await saveCatalogAccess(member.page, catalog.repository, [owner, { email: editor.email, role: "editor" }]),
		).toBe(200);

		await settings.editMember(editor.email);
		await settings.editEditorSwitch.uncheck();
		await settings.editForm.getByRole("button", { name: "Save", exact: true }).click();

		await expect(settings.editForm.getByRole("alert")).toContainText(
			"Editor and Catalog owner roles are available only to workspace editors",
		);
		expect(await workspaceEditors(member.page)).toContain(editor.email);
		await settings.editForm.getByRole("button", { name: "Cancel", exact: true }).click();
		await settings.answerCloseConfirmation("Close without saving");
		expect(
			await saveCatalogAccess(member.page, catalog.repository, [owner, { email: editor.email, role: "reader" }]),
		).toBe(200);
		await settings.editMember(editor.email);
		await settings.editEditorSwitch.uncheck();
		await settings.saveMember();
		expect(await workspaceEditors(member.page)).not.toContain(editor.email);
	});

	test("lets a catalog's owner without admin rights delete the catalog and refuses its reader", async ({
		createMember,
		member,
		seedAccount,
		addCatalog,
	}) => {
		const catalog = await addCatalog();
		const owner = await createMember({ active: true, editor: true });
		const reader = await createMember({ active: true });
		const access = [
			{ email: member.email, role: "catalogOwner" as const },
			{ email: owner.email, role: "catalogOwner" as const },
			{ email: reader.email, role: "reader" as const },
		];
		expect(await saveCatalogAccess(member.page, catalog.repository, access)).toBe(200);

		await signInAs(reader.page, seedAccount, reader.email);
		expect(await deleteCatalog(reader.page, catalog.repository)).toBe(403);
		expect(await catalogAccessOf(member.page, catalog.repository)).toHaveLength(3);

		await signInAs(owner.page, seedAccount, owner.email);
		expect(await deleteCatalog(owner.page, catalog.repository)).toBe(200);
		expect(await organizationRepositories(member.page)).not.toContain(catalog.repository);
	});
});
