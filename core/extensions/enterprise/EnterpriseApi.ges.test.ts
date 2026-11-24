/**
 * @jest-environment node
 */

import EnterpriseApi from "./EnterpriseApi";

const enterpriseApi = new EnterpriseApi("https://enterprise.gramax.local");

const workspaceOwnerUserToken = process.env.WORKSPACE_OWNER_USER_TOKEN;
const catalogOwnerUserToken = process.env.CATALOG_OWNER_USER_TOKEN;
const editorUserToken = process.env.EDITOR_USER_TOKEN;
const reviewerUserToken = process.env.REVIEWER_USER_TOKEN;
const readerUserToken = process.env.READER_USER_TOKEN;

const TOOLS = "workspace-tools";
const catalogsExceptTools = (catalogsPermissions: Record<string, string[]>) =>
	Object.entries(catalogsPermissions)
		.filter(([name]) => name !== TOOLS)
		.map(([, permissions]) => permissions);

describe("EnterpriseApi", () => {
	it("should be defined", async () => {
		expect(await enterpriseApi.check()).toBe(true);
	});

	describe("admin repositories table", () => {
		const TOOLS_REPOSITORY = `gramax-test/${TOOLS}`;
		const admin = (path: string) =>
			fetch(`https://enterprise.gramax.local/enterprise/config/resources/${path}`, {
				headers: { Authorization: `Bearer ${workspaceOwnerUserToken}` },
			});

		it("should not list the workspace tools repository, though the stand stores a file for it", async () => {
			const res = await admin("get");
			expect(res.status).toBe(200);
			const ids = ((await res.json()) as { id: string }[]).map((resource) => resource.id);
			expect(ids).toContain("gramax-test/editor");
			expect(ids).not.toContain(TOOLS_REPOSITORY);
		});

		it("should not give out the workspace tools repository by id", async () => {
			expect((await admin(`getOne?resourceId=${encodeURIComponent(TOOLS_REPOSITORY)}`)).status).toBe(404);
		});
	});

	describe("workspace owner user", () => {
		let user: Awaited<ReturnType<typeof enterpriseApi.getUser>>;
		beforeAll(async () => {
			console.log("workspaceOwnerUserToken", workspaceOwnerUserToken);
			user = await enterpriseApi.getUser(workspaceOwnerUserToken);
		});
		it("should have correct user info", () => {
			expect(user.info.mail).toBe("workspace-owner@test.com");
		});
		it("should have correct catalogs names", () => {
			expect(Object.keys(user.catalogsPermissions).sort()).toEqual([
				"catalog-owner",
				"editor",
				"ges-test",
				"git-yes-ges-no",
				"lfs",
				"new-catalog-3",
				"new-catalog-lfs",
				"new-catalog123",
				"new-catalog1234",
				"new-catalog12341",
				"new-catalog1234112",
				"new-catalog12341234123",
				"new-catalog1234141",
				"new-catalog12345",
				"new-catalog123456",
				"new-catalog13241234",
				"new-catwaealog123456",
				"new.catalog",
				"positive",
				"reader",
				"rev-test",
				"reviewer",
				"test-catalog",
				"test-main",
				"test-s",
				TOOLS,
			]);
		});
		it("should have correct workspace permissions", () => {
			expect(user.workspacePermissions).toEqual([
				"ConfigureWorkspace",
				"ConfigureCatalog",
				"ReadWorkspace",
				"EditCatalog",
				"EditCatalogContent",
				"ReadCatalogContent",
				"EditWorkspaceTools",
			]);
		});
		it("should have correct catalogs permissions", () => {
			const all = [
				"ConfigureWorkspace",
				"ConfigureCatalog",
				"ReadWorkspace",
				"EditCatalog",
				"EditCatalogContent",
				"ReadCatalogContent",
				"EditWorkspaceTools",
			];
			catalogsExceptTools(user.catalogsPermissions).forEach((permissions) => expect(permissions).toEqual(all));
			expect([...user.catalogsPermissions[TOOLS]].sort()).toEqual([...all].sort());
		});
	});

	describe("catalog owner user", () => {
		let user: Awaited<ReturnType<typeof enterpriseApi.getUser>>;
		beforeAll(async () => {
			console.log("catalogOwnerUserToken", catalogOwnerUserToken);
			user = await enterpriseApi.getUser(catalogOwnerUserToken);
		});
		it("should have correct user info", () => {
			expect(user.info.mail).toBe("catalog-owner@test.com");
		});
		it("should have correct catalogs names", () => {
			expect(Object.keys(user.catalogsPermissions).sort()).toEqual(["catalog-owner", "test-catalog", TOOLS]);
		});
		it("should have correct workspace permissions", () => {
			expect(user.workspacePermissions).toEqual([
				"ReadWorkspace",
				"EditCatalog",
				"EditCatalogContent",
				"ReadCatalogContent",
				"EditWorkspaceTools",
			]);
		});
		it("should edit the workspace tools as a workspace editor", () => {
			expect(user.catalogsPermissions[TOOLS]).toEqual([
				"ReadWorkspace",
				"EditCatalog",
				"EditCatalogContent",
				"ReadCatalogContent",
				"EditWorkspaceTools",
			]);
		});
		it("should have correct catalogs permissions", () => {
			catalogsExceptTools(user.catalogsPermissions).forEach((permissions) =>
				expect(permissions).toEqual([
					"ConfigureCatalog",
					"ReadWorkspace",
					"EditCatalog",
					"EditCatalogContent",
					"ReadCatalogContent",
					"EditWorkspaceTools",
				]),
			);
		});
	});

	describe("editor user", () => {
		let user: Awaited<ReturnType<typeof enterpriseApi.getUser>>;
		beforeAll(async () => {
			user = await enterpriseApi.getUser(editorUserToken);
		});
		it("should have correct user info", () => {
			expect(user.info.mail).toBe("editor@test.com");
		});
		it("should have correct catalogs names", () => {
			expect(Object.keys(user.catalogsPermissions).sort()).toEqual(["editor", "test-catalog", TOOLS]);
		});
		it("should have correct workspace permissions", () => {
			expect(user.workspacePermissions).toEqual([
				"ReadWorkspace",
				"EditCatalog",
				"EditCatalogContent",
				"ReadCatalogContent",
				"EditWorkspaceTools",
			]);
		});
		it("should have correct catalogs permissions", () => {
			Object.values(user.catalogsPermissions).forEach((permissions) =>
				expect(permissions).toEqual([
					"ReadWorkspace",
					"EditCatalog",
					"EditCatalogContent",
					"ReadCatalogContent",
					"EditWorkspaceTools",
				]),
			);
		});
	});

	describe("reviewer user", () => {
		let user: Awaited<ReturnType<typeof enterpriseApi.getUser>>;
		beforeAll(async () => {
			user = await enterpriseApi.getUser(reviewerUserToken);
		});
		it("should have correct user info", () => {
			expect(user.info.mail).toBe("reviewer@test.com");
		});
		it("should have correct catalogs names", () => {
			expect(Object.keys(user.catalogsPermissions).sort()).toEqual(["reviewer", "test-catalog", TOOLS]);
		});
		it("should have correct workspace permissions", () => {
			expect(user.workspacePermissions).toEqual([]);
		});
		it("should read the workspace tools", () => {
			expect(user.catalogsPermissions[TOOLS]).toEqual(["ReadCatalogContent"]);
		});
		it("should have correct catalogs permissions", () => {
			catalogsExceptTools(user.catalogsPermissions).forEach((permissions) =>
				expect(permissions).toEqual(["EditCatalogContent", "ReadCatalogContent"]),
			);
		});
	});

	describe("reader user", () => {
		let user: Awaited<ReturnType<typeof enterpriseApi.getUser>>;
		beforeAll(async () => {
			user = await enterpriseApi.getUser(readerUserToken);
		});
		it("should have correct user info", () => {
			expect(user.info.mail).toBe("reader@test.com");
		});
		it("should have correct catalogs names", () => {
			expect(Object.keys(user.catalogsPermissions).sort()).toEqual(["reader", "test-catalog", TOOLS]);
		});
		it("should have correct workspace permissions", () => {
			expect(user.workspacePermissions).toEqual([]);
		});
		it("should only read the workspace tools, though the stand's stale tools file names them editor", () => {
			expect(user.catalogsPermissions[TOOLS]).toEqual(["ReadCatalogContent"]);
		});
		it("should have correct catalogs permissions", () => {
			Object.values(user.catalogsPermissions).forEach((permissions) =>
				expect(permissions).toEqual(["ReadCatalogContent"]),
			);
		});
	});
});
