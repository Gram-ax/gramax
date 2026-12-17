import {
	buildCatalogMenu,
	hasCatalogMenuItems,
	type MenuItemDescriptorApp,
} from "@components/Actions/CatalogActions/buildCatalogMenu";
import type { CatalogActionsContextValue } from "@components/Actions/CatalogActions/CatalogActionsContext";
import { act, render, screen } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { Fragment, type ReactNode } from "react";
import type { WorkspaceToolsState } from "../../model/types";
import { useWorkspaceToolsStore } from "../store/useWorkspaceToolsStore";
import { toolsState } from "../testUtils/toolsState";

/** The app the menu runs in: DocPortal is read-only as a whole, the web only in the catalogs a user reads. */
type App = { isDocportal: boolean; readsCatalogOnly: boolean; canConfigureWorkspace: boolean; isLogged: boolean };

const WEB: App = { isDocportal: false, readsCatalogOnly: false, canConfigureWorkspace: true, isLogged: true };
const mockApp: App = { ...WEB };

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));
jest.mock("@core-ui/PlatformService", () => ({
	PlatformServiceNew: {
		get isDocPortal() {
			return mockApp.isDocportal;
		},
		get isWeb() {
			return !mockApp.isDocportal;
		},
		isDesktop: false,
		isStatic: false,
		isStaticCli: false,
	},
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isDocportal: mockApp.isDocportal, isWeb: !mockApp.isDocportal, isTauri: false }),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return {
				isLogged: mockApp.isLogged,
				conf: { basePath: "", isReadOnly: mockApp.isDocportal || mockApp.readsCatalogOnly },
			};
		},
	},
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { current: () => ({ path: "workspace" }) },
}));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { useCheckPermission: () => mockApp.canConfigureWorkspace },
}));
jest.mock("../api/workspaceToolsApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	DISABLED_STATE: { enabled: false },
	useWorkspaceToolsApi: () => ({}),
}));
jest.mock("@ext/localization/locale/translate", () => {
	const actual = jest.requireActual("@ext/localization/locale/translate");
	return {
		...actual,
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: (key: string, values?: Record<string, string | number>) =>
			key.startsWith("workspace-tools.") ? actual.default(key, values, "ru") : key,
		getCurrentLanguage: () => "ru",
	};
});

const TOOLS = "workspace-tools";
const OPEN = "Общие материалы";
const RELOAD = "Загрузить заново";

/** The context `CatalogActionsProvider` gives the app above, for a catalog of that app. */
const menuOf = (catalogName: string, patch: Partial<CatalogActionsContextValue> = {}) =>
	buildCatalogMenu({
		catalogName,
		canConfigure: true,
		canConfigureWorkspace: mockApp.canConfigureWorkspace,
		hasSource: true,
		hasWorkspaceGesUrl: true,
		isAiEnabled: true,
		isLegacyAiAvailable: true,
		renderDeleteCatalog: true,
		isMac: false,
		isReadOnly: mockApp.isDocportal || mockApp.readsCatalogOnly,
		limitedActions: catalogName === TOOLS,
		itemLinks: [],
		...patch,
	} as CatalogActionsContextValue);

const visibleIds = (items: MenuItemDescriptorApp[]): string[] =>
	items
		.filter((item) => item.visible)
		.flatMap((item) => [item.id, ...(item.children ? visibleIds(item.children) : [])])
		.filter((id) => !id.startsWith("separator-"));

const setState = (state: WorkspaceToolsState = toolsState()) =>
	act(() => useWorkspaceToolsStore.getState().setState(null, state));

const noLinks = { catalog: null, fragments: null, templates: null };

/** Draws the tools' item as `CatalogActions` does: only when its descriptor is visible. */
const openMenu = async (items: MenuItemDescriptorApp[]) => {
	const shown = items.filter((item) => item.visible && item.id === "workspace-tools");
	await act(async () => {
		render(
			<TooltipProvider>
				<DropdownMenu open>
					<DropdownMenuTrigger />
					<DropdownMenuContent>
						{shown.map((item) => (
							<Fragment key={item.id}>
								{(item.component as (props: undefined) => ReactNode)(undefined)}
							</Fragment>
						))}
					</DropdownMenuContent>
				</DropdownMenu>
			</TooltipProvider>,
		);
	});
};

const item = (name: string) => screen.queryByRole("menuitem", { name });

beforeEach(() => Object.assign(mockApp, WEB));

describe("catalog menu of the tools catalog", () => {
	test("keeps only the health check and Reload", () => {
		setState();

		expect(visibleIds(menuOf(TOOLS))).toEqual(["navigation-title", "healthcheck", "workspace-tools"]);
	});

	test("on DocPortal offers Reload to a workspace administrator, which the command accepts", async () => {
		Object.assign(mockApp, { isDocportal: true, canConfigureWorkspace: true });
		setState();

		expect(hasCatalogMenuItems(menuOf(TOOLS))).toBe(true);
		await openMenu(menuOf(TOOLS));
		expect(item(RELOAD)).not.toBeNull();
	});

	test("on DocPortal is not offered to anyone else, as the command refuses them", () => {
		Object.assign(mockApp, { isDocportal: true, canConfigureWorkspace: false });
		setState();

		expect(hasCatalogMenuItems(menuOf(TOOLS))).toBe(false);
	});

	test("on the web offers Reload to a reader of the tools too, whose copy is their own", async () => {
		Object.assign(mockApp, { readsCatalogOnly: true, canConfigureWorkspace: false });
		setState();

		expect(visibleIds(menuOf(TOOLS))).toEqual(["navigation-title", "workspace-tools"]);
		await openMenu(menuOf(TOOLS));
		expect(item(RELOAD)).not.toBeNull();
	});

	test("gains Reload when the state arrives after the menu opened", async () => {
		setState({ enabled: false });
		await openMenu(menuOf(TOOLS));
		expect(item(RELOAD)).toBeNull();

		setState();

		expect(item(RELOAD)).not.toBeNull();
		expect(item(OPEN)).toBeNull();
	});
});

describe("catalog menu of an ordinary catalog", () => {
	test("keeps its own items and shows nothing of the tools while the feature is off", async () => {
		setState({ enabled: false });

		expect(visibleIds(menuOf("docs"))).toEqual(
			expect.arrayContaining(["catalog-settings", "notes", "healthcheck", "delete-catalog"]),
		);
		await openMenu(menuOf("docs"));
		expect(item(OPEN)).toBeNull();
		expect(screen.queryByRole("separator")).toBeNull();
	});

	test.each([
		["are there", toolsState()],
		["are not there yet", toolsState({ status: "absent", onDisk: false, links: noLinks })],
	])("offers no way into the tools, which the account menu leads to, when they %s", async (_, state) => {
		setState(state);

		expect(visibleIds(menuOf("docs"))).not.toContain(TOOLS);
		await openMenu(menuOf("docs"));
		expect(item(OPEN)).toBeNull();
		expect(screen.queryByRole("separator")).toBeNull();
	});

	// Export moved from this menu to the share popover; favorites still keep the menu in a read-only app.
	test("is offered in a read-only app, for adding the catalog to favorites", () => {
		mockApp.isDocportal = true;
		setState();

		const menu = menuOf("docs");
		expect(hasCatalogMenuItems(menu)).toBe(true);
		expect(visibleIds(menu)).toContain("toggle-favorite");
	});
});

describe("catalog menu delete items", () => {
	const deleteIds = (patch: Partial<CatalogActionsContextValue>) =>
		visibleIds(menuOf("docs", { gesCloudEnabled: false, canConfigureCatalog: true, ...patch })).filter((id) =>
			id.startsWith("delete-catalog"),
		);

	test("a published catalog in a GES space offers both deletions to who configures it", () => {
		expect(deleteIds({})).toEqual(["delete-catalog", "delete-catalog-from-space"]);
	});

	test("hides deleting from the space from who does not configure the catalog", () => {
		expect(deleteIds({ canConfigureCatalog: false })).toEqual(["delete-catalog"]);
	});

	test("an unpublished catalog keeps the single deletion", () => {
		expect(deleteIds({ hasSource: false })).toEqual(["delete-catalog"]);
	});

	test("outside a GES space there is only the local deletion", () => {
		expect(deleteIds({ hasWorkspaceGesUrl: false })).toEqual(["delete-catalog"]);
	});
});
