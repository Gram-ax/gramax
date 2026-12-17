import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { PermissionMapType } from "@ext/security/logic/PermissionMap/IPermissionMap";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { useCanSeeCatalogSync, useCanSeeNavigationBottom } from "./useCanSeeNavigationBottom";

const mockPlatform = { isDocportal: true, isStatic: false, isStaticCli: false, isTauri: false, isWeb: false };
let mockIsStorageConnected = true;
let mockCatalogProps: {
	name?: string;
	sourceName?: string;
	resolvedVersion?: { name: string } | null;
	repositoryError?: Error | null;
} = {
	name: "docs",
	sourceName: "enterprise.example.com",
	resolvedVersion: null,
	repositoryError: null,
};

jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => mockPlatform }));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { current: () => ({ path: "/workspace" }) },
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: typeof mockCatalogProps }) => unknown) =>
		selector({ data: mockCatalogProps }),
}));
jest.mock("@ext/enterprise/utils/useIsEnterprise", () => ({ useIsEnterprise: () => true }));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { enterpriseCloud: { enabled: false } } } },
}));
jest.mock("@ext/storage/logic/utils/useStorage", () => ({
	useIsStorageConnected: () => mockIsStorageConnected,
}));

type GrantedPermissions = {
	workspace?: string[];
	catalogs?: Record<string, string[]>;
};

const renderWithPermissions = <T,>(hook: () => T, granted: GrantedPermissions) => {
	const workspacePermissions = granted.workspace ? { "/workspace": { permissions: granted.workspace } } : {};
	const catalogPermissions = Object.fromEntries(
		Object.entries(granted.catalogs ?? {}).map(([name, permissions]) => [name, { permissions }]),
	);
	const permissions = JSON.stringify({
		global: null,
		workspace: { type: PermissionMapType.strict, permissions: workspacePermissions },
		catalog: { type: PermissionMapType.strict, permissions: catalogPermissions },
	});

	return renderHook(hook, {
		wrapper: ({ children }: { children: ReactNode }) =>
			PermissionService.Init({ children: <>{children}</>, pageProps: { context: { permissions } } as never }),
	}).result.current;
};

const canSeeBottom = (granted: GrantedPermissions) => renderWithPermissions(useCanSeeNavigationBottom, granted);
const canSeeSync = (granted: GrantedPermissions) => renderWithPermissions(useCanSeeCatalogSync, granted);

describe("useCanSeeNavigationBottom and useCanSeeCatalogSync", () => {
	beforeEach(() => {
		mockPlatform.isDocportal = true;
		mockPlatform.isStatic = false;
		mockPlatform.isStaticCli = false;
		mockPlatform.isTauri = false;
		mockPlatform.isWeb = false;
		mockIsStorageConnected = true;
		mockCatalogProps = {
			name: "docs",
			sourceName: "enterprise.example.com",
			resolvedVersion: null,
			repositoryError: null,
		};
	});

	test("grants only catalog sync (not full bottom navigation with branch switching) to the owner of the current catalog on DocPortal", () => {
		const ownerOfDocs: GrantedPermissions = {
			workspace: ["ReadWorkspace", "EditCatalog", "EditCatalogContent", "ReadCatalogContent"],
			catalogs: { docs: ["ConfigureCatalog", "EditCatalog", "EditCatalogContent", "ReadCatalogContent"] },
		};

		expect(canSeeBottom(ownerOfDocs)).toBe(false);
		expect(canSeeSync(ownerOfDocs)).toBe(true);
	});

	test("keeps full navigation bottom on DocPortal for a workspace-wide catalog owner", () => {
		expect(
			canSeeBottom({
				workspace: ["ConfigureCatalog"],
				catalogs: { docs: ["ReadCatalogContent"] },
			}),
		).toBe(true);
	});

	test("keeps full navigation bottom on DocPortal for a workspace admin", () => {
		expect(
			canSeeBottom({
				workspace: ["ConfigureWorkspace"],
				catalogs: { docs: ["ReadCatalogContent"] },
			}),
		).toBe(true);
	});

	test("hides catalog sync on DocPortal when storage is not connected or the repository is broken", () => {
		const ownerOfDocs: GrantedPermissions = {
			catalogs: { docs: ["ConfigureCatalog", "EditCatalog", "EditCatalogContent", "ReadCatalogContent"] },
		};

		mockIsStorageConnected = false;
		expect(canSeeSync(ownerOfDocs)).toBe(false);

		mockIsStorageConnected = true;
		mockCatalogProps.repositoryError = new Error("broken");
		expect(canSeeSync(ownerOfDocs)).toBe(false);
	});

	test("hides both controls on DocPortal for the owner of another catalog", () => {
		const ownerOfOther: GrantedPermissions = {
			workspace: ["ReadWorkspace", "EditCatalog", "EditCatalogContent", "ReadCatalogContent"],
			catalogs: {
				other: ["ConfigureCatalog", "EditCatalog", "EditCatalogContent", "ReadCatalogContent"],
				docs: ["EditCatalog", "EditCatalogContent", "ReadCatalogContent"],
			},
		};

		expect(canSeeBottom(ownerOfOther)).toBe(false);
		expect(canSeeSync(ownerOfOther)).toBe(false);
	});

	test("hides both controls on DocPortal for an editor without catalog owner permission", () => {
		const editor: GrantedPermissions = {
			workspace: ["ReadWorkspace", "EditCatalog", "EditCatalogContent", "ReadCatalogContent"],
			catalogs: { docs: ["EditCatalog", "EditCatalogContent", "ReadCatalogContent"] },
		};

		expect(canSeeBottom(editor)).toBe(false);
		expect(canSeeSync(editor)).toBe(false);
	});

	test("hides both controls on DocPortal for a reader", () => {
		const reader: GrantedPermissions = { catalogs: { docs: ["ReadCatalogContent"] } };

		expect(canSeeBottom(reader)).toBe(false);
		expect(canSeeSync(reader)).toBe(false);
	});

	test("hides both controls on DocPortal for a resolved version even for the catalog owner", () => {
		mockCatalogProps.resolvedVersion = { name: "v1.0" };
		const owner: GrantedPermissions = { catalogs: { docs: ["ConfigureCatalog"] } };

		expect(canSeeBottom(owner)).toBe(false);
		expect(canSeeSync(owner)).toBe(false);
	});

	test("hides both controls on static exports even for the catalog owner", () => {
		mockPlatform.isDocportal = false;
		mockPlatform.isStatic = true;
		const owner: GrantedPermissions = { catalogs: { docs: ["ConfigureCatalog"] } };

		expect(canSeeBottom(owner)).toBe(false);
		expect(canSeeSync(owner)).toBe(false);
	});

	test("keeps editor visibility for a reader in the web app", () => {
		mockPlatform.isDocportal = false;
		mockPlatform.isWeb = true;
		const reader: GrantedPermissions = { catalogs: { docs: ["ReadCatalogContent"] } };

		expect(canSeeBottom(reader)).toBe(true);
		expect(canSeeSync(reader)).toBe(false);
	});
});
