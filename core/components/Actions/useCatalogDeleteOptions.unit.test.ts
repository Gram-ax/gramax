import useCatalogDeleteOptions from "@components/Actions/useCatalogDeleteOptions";
import { renderHook } from "@testing-library/react";

type Env = "web" | "tauri" | "docportal";

const mockState = {
	env: "web" as Env,
	gesUrl: "" as string | undefined,
	cloud: { enabled: false, url: "" },
	canConfigureCatalog: true,
	canConfigureWorkspace: false,
};

jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({
		isWeb: mockState.env === "web",
		isTauri: mockState.env === "tauri",
		isDocportal: mockState.env === "docportal",
		environment: mockState.env,
	}),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return { conf: { enterpriseCloud: mockState.cloud, cloudServiceUrl: "" } };
		},
	},
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { current: () => ({ path: "workspace", enterprise: { gesUrl: mockState.gesUrl } }) },
}));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		useCheckPermission: (_permission: unknown, _workspacePath?: string, catalogName?: string) =>
			catalogName ? mockState.canConfigureCatalog : mockState.canConfigureWorkspace,
	},
}));

const optionsOf = (isPublished: boolean) =>
	renderHook(() => useCatalogDeleteOptions("docs", isPublished)).result.current;

beforeEach(() => {
	Object.assign(mockState, {
		env: "web",
		gesUrl: "https://ges.test",
		cloud: { enabled: false, url: "" },
		canConfigureCatalog: true,
		canConfigureWorkspace: false,
	});
});

describe("catalog delete options", () => {
	test("a published catalog in a GES space offers both deletions to whoever configures it", () => {
		expect(optionsOf(true)).toEqual({ plain: false, fromDevice: true, fromSpace: true });
	});

	test("a published catalog in a GES space offers only deleting from the device to whoever does not configure it", () => {
		mockState.canConfigureCatalog = false;

		expect(optionsOf(true)).toEqual({ plain: false, fromDevice: true, fromSpace: false });
	});

	test("an unpublished catalog in a GES space keeps the single deletion", () => {
		expect(optionsOf(false)).toEqual({ plain: true, fromDevice: false, fromSpace: false });
	});

	test("a catalog outside a GES space keeps the single deletion", () => {
		mockState.gesUrl = undefined;

		expect(optionsOf(true)).toEqual({ plain: true, fromDevice: false, fromSpace: false });
	});

	test("a published catalog in a GES Cloud space on the desktop offers both deletions to whoever configures it", () => {
		Object.assign(mockState, {
			env: "tauri",
			gesUrl: undefined,
			cloud: { enabled: true, url: "https://cloud.test" },
		});

		expect(optionsOf(true)).toEqual({ plain: false, fromDevice: true, fromSpace: true });
	});

	test("a DocPortal keeps the old single deletion for the workspace owner", () => {
		Object.assign(mockState, { env: "docportal", canConfigureWorkspace: true });

		expect(optionsOf(true)).toEqual({ plain: true, fromDevice: false, fromSpace: false });
	});

	test("a DocPortal offers no deletion to who does not configure the workspace", () => {
		Object.assign(mockState, { env: "docportal", canConfigureWorkspace: false });

		expect(optionsOf(true)).toEqual({ plain: false, fromDevice: false, fromSpace: false });
	});
});
