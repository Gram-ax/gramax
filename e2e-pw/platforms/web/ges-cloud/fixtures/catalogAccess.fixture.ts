import { expect, type Page } from "@playwright/test";
import { REMOTE_LIST } from "@utils/budgets";
import { availableCatalogs, saveCatalogAccess } from "../utils/catalogAccess";
import { createCatalogRepository, deletePublishedRepository, getWorkspaceGroup } from "../utils/gitlab";
import { memberManagementTest } from "./memberManagement.fixture";

export type PreparedCatalog = { repository: string; title: string };

type CatalogAccessWorkerFixture = {
	/** Catalogs of the organization that only its owner has explicit access to; removed with the worker. */
	preparedCatalogs: PreparedCatalog[];
};

type CatalogAccessTestFixture = {
	/** The prepared catalogs, whose access returns to the owner alone after the test. */
	catalogs: PreparedCatalog[];
	/** Creates a catalog only the owner has access to, removed after the test: one a test may delete. */
	addCatalog: () => Promise<PreparedCatalog>;
};

const uniqueSuffix = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const prepareCatalog = async (
	page: Page,
	ownerEmail: string,
	account: number,
	catalog: PreparedCatalog,
): Promise<void> => {
	await createCatalogRepository(account, catalog.repository, catalog.title);
	expect(await saveCatalogAccess(page, catalog.repository, [{ email: ownerEmail, role: "catalogOwner" }])).toBe(200);
	await expect.poll(() => availableCatalogs(page), { timeout: REMOTE_LIST }).toContain(catalog.repository);
};

export const catalogAccessTest = memberManagementTest.extend<CatalogAccessTestFixture, CatalogAccessWorkerFixture>({
	preparedCatalogs: [
		async ({ member, seedAccount }, use) => {
			const group = await getWorkspaceGroup(member.page);
			const suffix = uniqueSuffix();
			const catalogs = ["A", "B"].map((letter) => ({
				repository: `${group}/e2e-catalog-access-${letter.toLowerCase()}-${suffix}`,
				title: `E2E Access Catalog ${letter} ${suffix}`,
			}));
			const created: PreparedCatalog[] = [];
			try {
				for (const catalog of catalogs) {
					created.push(catalog);
					await prepareCatalog(member.page, member.email, seedAccount.account, catalog);
				}
				await use(catalogs);
			} finally {
				for (const { repository } of created) await deletePublishedRepository(member.page, repository);
			}
		},
		{ scope: "worker" },
	],

	addCatalog: async ({ member, seedAccount }, use) => {
		const created: PreparedCatalog[] = [];
		try {
			await use(async () => {
				const suffix = uniqueSuffix();
				const catalog = {
					repository: `${await getWorkspaceGroup(member.page)}/e2e-catalog-disposable-${suffix}`,
					title: `E2E Disposable Catalog ${suffix}`,
				};
				created.push(catalog);
				await prepareCatalog(member.page, member.email, seedAccount.account, catalog);
				return catalog;
			});
		} finally {
			for (const { repository } of created) await deletePublishedRepository(member.page, repository);
		}
	},

	catalogs: async ({ preparedCatalogs, member }, use) => {
		try {
			await use(preparedCatalogs);
		} finally {
			for (const { repository } of preparedCatalogs)
				await saveCatalogAccess(member.page, repository, [{ email: member.email, role: "catalogOwner" }]);
		}
	},
});
