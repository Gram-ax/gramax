import { expect } from "@playwright/test";
import { catalogAccessTest as test } from "../fixtures/catalogAccess.fixture";
import { GesCloudCatalogsPom } from "../pom/catalogs.pom";
import { catalogAccessOf, expectCatalogVisibility, saveCatalogAccess } from "../utils/catalogAccess";
import { signInAs } from "../utils/seedAccount";

test.describe("GES Cloud organization settings, Catalogs tab", () => {
	test.describe.configure({ mode: "default" });

	test("lists every catalog of the organization to the owner", async ({ member, catalogs }) => {
		const tab = new GesCloudCatalogsPom(member.page);

		await tab.reload();

		for (const { title } of catalogs) await expect(tab.row(title)).toBeVisible();
	});

	test("lists every catalog to an admin, those the admin has no access to included", async ({
		createMember,
		catalogs,
	}) => {
		const { page } = await createMember({ active: true, editor: true, admin: true });
		const tab = new GesCloudCatalogsPom(page);

		await tab.open();

		for (const { title } of catalogs) await expect(tab.row(title)).toBeVisible();
	});

	test("keeps the access an admin gives a member and opens only that catalog to the member", async ({
		createMember,
		member,
		seedAccount,
		catalogs: [catalog, otherCatalog],
	}) => {
		const { page: adminPage } = await createMember({ active: true, editor: true, admin: true });
		const reader = await createMember({ active: true });
		const tab = new GesCloudCatalogsPom(adminPage);
		await tab.open();
		await tab.openCatalog(catalog.title);

		await tab.addUser(reader.email, "Reader");
		await tab.saveCatalog();

		await tab.reload();
		await tab.openCatalog(catalog.title);
		await expect(tab.roleOf(reader.email)).toHaveText("Reader");
		expect(await catalogAccessOf(member.page, catalog.repository)).toContainEqual({
			email: reader.email,
			role: "reader",
		});
		await signInAs(reader.page, seedAccount, reader.email);
		await expectCatalogVisibility(reader.page, {
			visible: [catalog.repository],
			hidden: [otherCatalog.repository],
		});
	});

	test("closes a catalog to a member whose access the owner takes away", async ({
		createMember,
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
		const tab = new GesCloudCatalogsPom(member.page);
		await tab.reload();
		await tab.openCatalog(catalog.title);

		await tab.removeUsers([reader.email]);
		await tab.saveCatalog();

		await tab.reload();
		await tab.openCatalog(catalog.title);
		await expect(tab.cardRow(reader.email)).toHaveCount(0);
		await expectCatalogVisibility(reader.page, { hidden: [catalog.repository] });
	});

	test("keeps a catalog open to the owner and admins after an admin removes the owner's access", async ({
		createMember,
		member,
		catalogs: [catalog],
	}) => {
		const { page: adminPage } = await createMember({ active: true, editor: true, admin: true });
		const tab = new GesCloudCatalogsPom(adminPage);
		await tab.open();
		await tab.openCatalog(catalog.title);

		await tab.removeUsers([member.email]);
		await tab.saveCatalog();

		expect(await catalogAccessOf(member.page, catalog.repository)).toEqual([]);
		await expectCatalogVisibility(member.page, { visible: [catalog.repository] });
		await expectCatalogVisibility(adminPage, { visible: [catalog.repository] });
		const ownerTab = new GesCloudCatalogsPom(member.page);
		await ownerTab.reload();
		await expect(ownerTab.row(catalog.title)).toBeVisible();
	});
});
