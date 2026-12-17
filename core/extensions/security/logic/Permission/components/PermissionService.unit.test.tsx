import { readPermission } from "@ext/security/logic/Permission/Permissions";
import { PermissionMapType } from "@ext/security/logic/PermissionMap/IPermissionMap";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import PermissionService from "./PermissionService";

jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isTauri: false, isWeb: true }) }));
jest.mock("@ext/enterprise/utils/useIsEnterprise", () => ({ useIsEnterprise: () => true }));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { enterpriseCloud: { enabled: false } } } },
}));

const permissions = JSON.stringify({
	global: null,
	workspace: null,
	catalog: { type: PermissionMapType.strict, permissions: { rshb: { permissions: ["ReadCatalogContent"] } } },
});

const canRead = (catalogName: string) =>
	renderHook(() => PermissionService.useCheckPermission(readPermission, "/workspace", catalogName), {
		wrapper: ({ children }: { children: ReactNode }) =>
			PermissionService.Init({ children: <>{children}</>, pageProps: { context: { permissions } } as never }),
	}).result.current;

describe("PermissionService.useCheckPermission in enterprise", () => {
	test("grants the catalog's own permissions", () => {
		expect(canRead("rshb")).toBe(true);
	});

	test.each([
		["a commit", `rshb:commit-${"8".repeat(40)}`],
		["a diff", `rshb:dif-${"1".repeat(40)}-${"2".repeat(40)}`],
		["a branch", "rshb:releases%2Fv1.0"],
	])("grants the catalog's permissions to its revision at %s", (_, catalogName) => {
		expect(canRead(catalogName)).toBe(true);
	});

	test("does not grant them to another catalog", () => {
		expect(canRead("other:commit-abc")).toBe(false);
	});
});
