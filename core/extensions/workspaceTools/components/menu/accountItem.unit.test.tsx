import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { toast } from "@ui-kit/Toast";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { WorkspaceToolsState } from "../../model/types";
import type { ApiResult } from "../api/workspaceToolsApi";
import { useWorkspaceToolsStore } from "../store/useWorkspaceToolsStore";
import { answer, toolsState } from "../testUtils/toolsState";
import { WorkspaceToolsAccountItem } from "./WorkspaceToolsAccountItem";

const mockApp = { isDocportal: false, isLogged: true };
const mockPushPath = jest.fn();
const mockApi = { ensure: jest.fn<Promise<ApiResult<WorkspaceToolsState>>, [boolean?]>() };

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));
jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isDocportal: mockApp.isDocportal, isWeb: !mockApp.isDocportal, isTauri: false }),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return { isLogged: mockApp.isLogged, conf: { basePath: "" } };
		},
	},
}));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));
jest.mock("../api/workspaceToolsApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	DISABLED_STATE: { enabled: false },
	useWorkspaceToolsApi: () => mockApi,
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
const HINT = "Фрагменты, шаблоны и скиллы, общие для всех каталогов пространства";
const noLinks = { catalog: null, fragments: null, templates: null };
const notThere = () => toolsState({ status: "absent", onDisk: false, links: noLinks });

const setState = (state: WorkspaceToolsState) => act(() => useWorkspaceToolsStore.getState().setState(null, state));

const renderIn = async (catalogName: string | null) => {
	const item = (
		<TooltipProvider>
			<DropdownMenu open>
				<DropdownMenuTrigger />
				<DropdownMenuContent>
					<WorkspaceToolsAccountItem />
				</DropdownMenuContent>
			</DropdownMenu>
		</TooltipProvider>
	);
	await act(async () => {
		render(
			catalogName ? (
				<CatalogStoreProvider data={{ name: catalogName } as ClientCatalogProps}>{item}</CatalogStoreProvider>
			) : (
				item
			),
		);
	});
};

const openItem = () => screen.queryByRole("menuitem", { name: OPEN });

const clickOpen = async () => {
	await act(async () => {
		fireEvent.click(screen.getByRole("menuitem", { name: OPEN }));
	});
};

beforeEach(() => {
	jest.clearAllMocks();
	Object.assign(mockApp, { isDocportal: false, isLogged: true });
	act(() => useWorkspaceToolsStore.setState({ dismissedErrorSeq: null, loadingCount: 0, workspace: null }));
	setState(toolsState());
});

describe("Workspace tools in the account menu", () => {
	test.each([
		["on the home page", null],
		["in an ordinary catalog", "docs"],
	])("lead into the tools %s", async (_, catalogName) => {
		await renderIn(catalogName);

		expect(openItem()).not.toBeNull();
	});

	test("are not offered inside the tools themselves", async () => {
		await renderIn(TOOLS);

		expect(openItem()).toBeNull();
	});

	test("open the tools catalog by its link", async () => {
		await renderIn("docs");

		await clickOpen();

		expect(mockPushPath).toHaveBeenCalledWith("/workspace-tools");
		expect(mockApi.ensure).not.toHaveBeenCalled();
	});

	test("say what the shared materials are once the item is focused", async () => {
		await renderIn("docs");

		fireEvent.keyDown(document.body, { key: "Tab" });
		await act(async () => {
			fireEvent.focus(screen.getByRole("menuitem", { name: OPEN }));
		});

		expect(screen.getByRole("tooltip").textContent).toBe(HINT);
	});
});

describe("Workspace tools in the account menu on DocPortal", () => {
	test.each([
		["are there", toolsState()],
		[
			"are a broken copy that keeps its link",
			toolsState({ status: "error", error: { kind: "read", message: "broken", seq: 1 } }),
		],
		["are not there", notThere()],
	])("are never offered, as DocPortal does not show the tools catalog, when the tools %s", async (_, state) => {
		mockApp.isDocportal = true;
		setState(state);

		await renderIn("docs");

		expect(openItem()).toBeNull();
	});
});

describe("Workspace tools in the account menu before the tools are there", () => {
	test("are not offered on the web while signed out, with no source to clone from", async () => {
		mockApp.isLogged = false;
		setState(notThere());

		await renderIn("docs");

		expect(openItem()).toBeNull();
	});

	test("are offered on the web while signed in, and the click clones the tools and opens them", async () => {
		setState(notThere());
		mockApi.ensure.mockResolvedValue(answer(toolsState()));
		await renderIn("docs");

		await clickOpen();

		expect(mockApi.ensure).toHaveBeenCalledWith(false);
		expect(mockPushPath).toHaveBeenCalledWith("/workspace-tools");
	});

	test("say they are not loaded yet when the clone brings nothing and there is no error to show", async () => {
		setState(notThere());
		mockApi.ensure.mockResolvedValue(answer(notThere()));
		await renderIn("docs");

		await clickOpen();

		expect(mockPushPath).not.toHaveBeenCalled();
		expect(toast).toHaveBeenCalledWith(
			"Общие материалы еще не загружены. Попробуйте позже.",
			expect.objectContaining({ status: "info" }),
		);
	});

	test("show the failed clone's error again instead of a toast", async () => {
		const error = { kind: "clone" as const, message: "no access", seq: 3 };
		setState(notThere());
		act(() => useWorkspaceToolsStore.getState().dismissError(error.seq));
		mockApi.ensure.mockResolvedValue(answer(toolsState({ status: "error", onDisk: false, error, links: noLinks })));
		await renderIn("docs");

		await clickOpen();

		expect(useWorkspaceToolsStore.getState().dismissedErrorSeq).toBeNull();
		expect(toast).not.toHaveBeenCalled();
	});

	test("add nothing to a request that failed, which reports itself", async () => {
		setState(notThere());
		mockApi.ensure.mockResolvedValue({ ok: false });
		await renderIn("docs");

		await clickOpen();

		expect(mockPushPath).not.toHaveBeenCalled();
		expect(toast).not.toHaveBeenCalled();
	});
});
