import type { usePlatform } from "@core-ui/hooks/usePlatform";
import type IPermission from "@ext/security/logic/Permission/IPermission";
import {
	configureCatalogPermission,
	configureWorkspacePermission,
	editCatalogPermission,
} from "@ext/security/logic/Permission/Permissions";
import { renderHook } from "@testing-library/react";
import { useNotificationPermissions } from "./useNotificationPermissions";

const mockPermission = jest.fn<boolean, [IPermission, string, string?]>();
let mockPlatform: Pick<ReturnType<typeof usePlatform>, "isWeb" | "isTauri" | "isDocportal"> = {
	isWeb: false,
	isTauri: false,
	isDocportal: true,
};
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => mockPlatform }));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: jest module-factory flag
	__esModule: true,
	default: { current: () => ({ path: "workspace", enterprise: { gesUrl: "http://ges" } }) },
}));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: jest module-factory flag
	__esModule: true,
	default: { useCheckPermission: (...args: Parameters<typeof mockPermission>) => mockPermission(...args) },
}));

describe("subscription permissions", () => {
	test.each([
		["catalog owner", configureCatalogPermission, "catalog", true],
		["workspace owner", configureWorkspacePermission, undefined, true],
		["workspace-wide catalog owner", configureCatalogPermission, undefined, true],
		["editor", editCatalogPermission, "catalog", true],
	] as const)("%s has the corresponding subscription rights", (_role, permission, scope, canManage) => {
		mockPlatform = { isWeb: true, isTauri: false, isDocportal: false };
		mockPermission.mockImplementation(
			(wanted, workspace, catalog) => workspace === "workspace" && wanted === permission && scope === catalog,
		);
		expect(renderHook(() => useNotificationPermissions("catalog")).result.current).toEqual({
			canManageSubscribers: canManage,
			canManagePersonalSubscription: true,
		});
	});
	test("a reader has no subscription controls", () => {
		mockPlatform = { isWeb: true, isTauri: false, isDocportal: false };
		mockPermission.mockReturnValue(false);
		expect(
			renderHook(() => useNotificationPermissions("catalog")).result.current.canManagePersonalSubscription,
		).toBe(false);
	});
	test("portal users have no subscription controls even with ownership", () => {
		mockPermission.mockReturnValue(true);
		mockPlatform = { isWeb: false, isTauri: false, isDocportal: true };
		expect(renderHook(() => useNotificationPermissions("catalog")).result.current).toEqual({
			canManageSubscribers: false,
			canManagePersonalSubscription: false,
		});
	});
});
