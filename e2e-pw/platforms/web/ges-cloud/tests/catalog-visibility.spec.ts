import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { catalogAccessTest as test } from "../fixtures/catalogAccess.fixture";
import {
	catalogAccessOf,
	catalogListStatuses,
	expectCatalogVisibility,
	saveCatalogAccess,
} from "../utils/catalogAccess";
import { signInAs } from "../utils/seedAccount";

test.describe("GES Cloud catalog visibility", () => {
	test.describe.configure({ mode: "default" });

	test("shows no catalog to a member without access and still opens the home page", async ({
		createMember,
		seedAccount,
		catalogs,
	}) => {
		const reader = await createMember({ active: true });

		await signInAs(reader.page, seedAccount, reader.email);

		await expectCatalogVisibility(reader.page, { hidden: catalogs.map(({ repository }) => repository) });
		await expect(reader.page.getByRole("button", { name: "Account" })).toBeVisible();
		await expect(reader.page.getByRole("dialog")).toHaveCount(0, { timeout: GIT_CALL });
		for (const { title } of catalogs) await expect(reader.page.getByText(title)).toHaveCount(0);
	});

	test.describe("when the member's rights change", () => {
		test("leaves an admin who loses the rights only the catalogs given to them", async ({
			createMember,
			settings,
			member,
			catalogs: [given, inherited],
		}) => {
			const admin = await createMember({ active: true, editor: true, admin: true });
			const access = [
				{ email: member.email, role: "catalogOwner" as const },
				{ email: admin.email, role: "reader" as const },
			];
			expect(await saveCatalogAccess(member.page, given.repository, access)).toBe(200);
			await expectCatalogVisibility(admin.page, { visible: [given.repository, inherited.repository] });

			await settings.editMember(admin.email);
			await settings.editAdminSwitch.uncheck();
			await settings.saveMember();

			await expectCatalogVisibility(admin.page, { visible: [given.repository], hidden: [inherited.repository] });
		});

		test("shows every catalog to a member who becomes an admin", async ({
			createMember,
			settings,
			seedAccount,
			catalogs,
		}) => {
			const repositories = catalogs.map(({ repository }) => repository);
			const reader = await createMember({ active: true });
			await signInAs(reader.page, seedAccount, reader.email);
			await expectCatalogVisibility(reader.page, { hidden: repositories });

			await settings.editMember(reader.email);
			await settings.editEditorSwitch.check();
			await settings.editAdminSwitch.check();
			await settings.saveMember();

			await expectCatalogVisibility(reader.page, { visible: repositories });
		});

		test("refuses every catalog to a removed member and keeps the access away after a new invitation", async ({
			createMember,
			settings,
			member,
			seedAccount,
			catalogs: [catalog],
		}) => {
			const reader = await createMember({ active: true });
			const access = [
				{ email: member.email, role: "catalogOwner" as const },
				{ email: reader.email, role: "reader" as const },
			];
			expect(await saveCatalogAccess(member.page, catalog.repository, access)).toBe(200);
			await signInAs(reader.page, seedAccount, reader.email);
			await expectCatalogVisibility(reader.page, { visible: [catalog.repository] });

			await settings.selectMembers([reader.email]);
			await settings.openDelete();
			await settings.confirmDelete();

			expect(await catalogListStatuses(reader.page)).toEqual([404, 404]);
			// A signed-in page can accept the new invitation in the background.
			await reader.page.close();
			const readerAccess = expect.objectContaining({ email: reader.email });
			expect(await catalogAccessOf(member.page, catalog.repository)).not.toContainEqual(readerAccess);
			await settings.invite(reader.email);
			await expect(settings.row(reader.email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
			expect(await catalogAccessOf(member.page, catalog.repository)).not.toContainEqual(readerAccess);
		});
	});
});
