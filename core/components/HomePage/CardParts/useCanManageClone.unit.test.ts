import { renderHook } from "@testing-library/react";
import { useCanCloneAvailable, useCanManageClone } from "./useCanManageClone";

const mockPlatform = { isDocportal: true };
let mockGranted: { workspace: string[]; catalogs: Record<string, string[]> } = { workspace: [], catalogs: {} };

jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => mockPlatform }));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { current: () => ({ path: "/workspace" }) },
}));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		useCheckPermission: (permission: { getValues(): string[] }, _workspacePath: string, catalogName?: string) => {
			const granted = catalogName ? (mockGranted.catalogs[catalogName] ?? []) : mockGranted.workspace;
			return granted.some((name) => permission.getValues().includes(name.toLowerCase()));
		},
	},
}));

const canManage = (catalogName = "docs") => renderHook(() => useCanManageClone(catalogName)).result.current;
const canCloneAvailable = (catalogName = "docs") => renderHook(() => useCanCloneAvailable(catalogName)).result.current;

describe("useCanManageClone", () => {
	beforeEach(() => {
		mockPlatform.isDocportal = true;
		mockGranted = { workspace: [], catalogs: {} };
	});

	test("a DocPortal reader may not", () => {
		mockGranted.catalogs.docs = ["ReadCatalogContent"];

		expect(canManage()).toBe(false);
	});

	test("the owner of another catalog may not", () => {
		mockGranted.catalogs.other = ["ConfigureCatalog"];

		expect(canManage()).toBe(false);
	});

	test.each([
		["configures the workspace", { workspace: ["ConfigureWorkspace"], catalogs: {} }],
		["configures every catalog of the workspace", { workspace: ["ConfigureCatalog"], catalogs: {} }],
		["configures this catalog", { workspace: [], catalogs: { docs: ["ConfigureCatalog"] } }],
	])("a DocPortal user who %s may", (_, granted) => {
		mockGranted = granted;

		expect(canManage()).toBe(true);
	});

	test("anyone may in the desktop and web apps, which check nothing on a server", () => {
		mockPlatform.isDocportal = false;

		expect(canManage()).toBe(true);
	});
});

describe("useCanCloneAvailable", () => {
	beforeEach(() => {
		mockPlatform.isDocportal = true;
		mockGranted = { workspace: [], catalogs: {} };
	});

	test("a DocPortal reader may not", () => {
		mockGranted.catalogs.docs = ["ReadCatalogContent"];

		expect(canCloneAvailable()).toBe(false);
	});

	test("a DocPortal user who configures every catalog may not, as the catalog is not registered yet", () => {
		mockGranted = { workspace: ["ConfigureCatalog"], catalogs: { docs: ["ConfigureCatalog"] } };

		expect(canCloneAvailable()).toBe(false);
	});

	test("a DocPortal user who configures the workspace may", () => {
		mockGranted.workspace = ["ConfigureWorkspace"];

		expect(canCloneAvailable()).toBe(true);
	});

	test("anyone may in the desktop and web apps, which check nothing on a server", () => {
		mockPlatform.isDocportal = false;

		expect(canCloneAvailable()).toBe(true);
	});
});
