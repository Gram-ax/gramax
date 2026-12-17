import { loadResourceAccess } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessLoader";
import { saveResourceAccess } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessSave";
import { GesError } from "@ext/enterprise/errors/GesError";
import {
	configureCatalogPermission,
	configureWorkspacePermission,
	editCatalogContentPermission,
	editCatalogPermission,
} from "@ext/security/logic/Permission/Permissions";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useShareState } from "./useShareState";

const mockPermissions = new Set<unknown>();
const mockCatalogResource = {
	catalog: { name: "catalog", sourceName: "source", link: { status: "published" } },
	email: "person@example.com",
	gesUrl: "https://ges.example",
	isCloud: true,
	isEnterprise: false,
	isOpenSource: false,
	page: { conf: { isReadOnly: false, enterpriseCloud: { url: "https://cloud.example" } } },
	resourceId: "group/catalog",
	token: "token",
	workspace: { path: "workspace" },
};

jest.mock("./useCatalogResource", () => ({ useCatalogResource: () => mockCatalogResource }));
jest.mock("@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessLoader", () => ({
	loadResourceAccess: jest.fn(),
}));
jest.mock("@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessSave", () => ({
	saveResourceAccess: jest.fn(),
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isWeb: true }) }));
jest.mock("@ext/enterprise/EnterpriseService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: jest.fn(),
}));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: { useCheckPermission: (permission: unknown) => mockPermissions.has(permission) },
}));

const load = jest.mocked(loadResourceAccess);
const save = jest.mocked(saveResourceAccess);

beforeEach(() => {
	mockPermissions.clear();
	mockCatalogResource.isCloud = true;
	mockCatalogResource.isEnterprise = false;
	load.mockReset();
	load.mockResolvedValue({
		editorSeats: null,
		error: false,
		membersError: false,
		members: [],
		groups: {},
		resource: null,
	});
});

it.each(["reader", "editor", "catalog owner"])(
	"does not load Cloud access for a catalog %s, even on open or focus",
	(role) => {
		if (role !== "reader") {
			mockPermissions.add(editCatalogContentPermission);
			mockPermissions.add(editCatalogPermission);
		}
		if (role === "catalog owner") mockPermissions.add(configureCatalogPermission);
		const { result, rerender } = renderHook(({ isOpen }) => useShareState({ isOpen }), {
			initialProps: { isOpen: false },
		});
		rerender({ isOpen: true });
		act(() => {
			window.dispatchEvent(new Event("focus"));
		});
		expect(load).not.toHaveBeenCalled();
		expect(result.current.canLoadAccess).toBe(false);
		expect(result.current.canEditAccess).toBe(false);
		expect(result.current.status).toBe("reader");
	},
);

it.each(["organization admin", "organization owner"])("keeps loading Cloud access for an %s", async () => {
	mockPermissions.add(configureCatalogPermission);
	mockPermissions.add(configureWorkspacePermission);
	const { result } = renderHook(() => useShareState({ isOpen: true }));
	await waitFor(() => expect(load).toHaveBeenCalled());
	expect(result.current.canLoadAccess).toBe(true);
	expect(result.current.canEditAccess).toBe(true);
});

it("preserves access loading for a GES catalog editor", async () => {
	mockCatalogResource.isCloud = false;
	mockCatalogResource.isEnterprise = true;
	mockPermissions.add(editCatalogContentPermission);
	mockPermissions.add(editCatalogPermission);
	const { result } = renderHook(() => useShareState({ isOpen: true }));
	await waitFor(() => expect(load).toHaveBeenCalled());
	expect(result.current.canLoadAccess).toBe(true);
	expect(result.current.canEditAccess).toBe(false);
});

it.each([
	["catalog owner", false],
	["workspace admin", true],
])("preserves access management for a GES %s", async (_role, canConfigureWorkspace) => {
	mockCatalogResource.isCloud = false;
	mockCatalogResource.isEnterprise = true;
	mockPermissions.add(configureCatalogPermission);
	if (canConfigureWorkspace) mockPermissions.add(configureWorkspacePermission);
	const { result } = renderHook(() => useShareState({ isOpen: true }));
	await waitFor(() => expect(load).toHaveBeenCalled());
	expect(result.current.canLoadAccess).toBe(true);
	expect(result.current.canEditAccess).toBe(true);
	expect(result.current.canManageCloudEditors).toBe(canConfigureWorkspace);
});

it("keeps the access and its status after a refused save, then reloads the access", async () => {
	mockPermissions.add(configureCatalogPermission);
	mockPermissions.add(configureWorkspacePermission);
	const access = { users: [{ value: "other@example.com", role: "reader" as const }], groups: [] };
	load.mockResolvedValue({
		editorSeats: null,
		error: false,
		membersError: false,
		members: [],
		groups: {},
		resource: { id: "group/catalog", mainBranch: "main", mainBranchProtected: false, access },
	});
	save.mockRejectedValue(new GesError("not-found"));
	const { result } = renderHook(() => useShareState({ isOpen: true }));
	await waitFor(() => expect(result.current.access).toEqual(access));
	const loadsBeforeSave = load.mock.calls.length;

	await act(() => expect(result.current.saveAccess({ users: [], groups: [] })).rejects.toThrow(GesError));

	expect(result.current.accessError).toBe(false);
	expect(result.current.status).toBe("restricted");
	expect(result.current.access).toEqual(access);
	expect(load.mock.calls.length).toBeGreaterThan(loadsBeforeSave);
});
