import { act, render, screen } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import type { ToolsTreeNode, WorkspaceToolsState } from "../../model/types";
import { WorkspaceToolsPanelContent } from "../panel/WorkspaceToolsPanelContent";
import { WorkspaceToolsPicker } from "../picker/WorkspaceToolsPicker";
import { useWorkspaceToolsStore } from "../store/useWorkspaceToolsStore";
import { toolsState } from "../testUtils/toolsState";

const mockTree = { nodes: [] as ToolsTreeNode[] };
const mockApi = { getTree: jest.fn(async () => ({ ok: true as const, value: mockTree.nodes })) };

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
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { useCheckPermission: () => false },
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isDocportal: false, isWeb: true }) }));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { basePath: "", isReadOnly: false } } },
}));
jest.mock("../api/workspaceToolsApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	DISABLED_STATE: { enabled: false },
	useWorkspaceToolsApi: () => mockApi,
}));

const inMenu = (children: ReactNode) => (
	<DropdownMenu open>
		<DropdownMenuTrigger />
		<DropdownMenuContent>{children}</DropdownMenuContent>
	</DropdownMenu>
);

const show = async (state: WorkspaceToolsState, where: "panel" | "picker", loading = false) => {
	act(() => {
		useWorkspaceToolsStore.setState({ workspace: null, loadingCount: loading ? 1 : 0 });
		useWorkspaceToolsStore.getState().setState(null, state);
	});
	const content =
		where === "panel" ? (
			<WorkspaceToolsPanelContent onQueryChange={jest.fn()} query="" type="fragment" />
		) : (
			inMenu(
				<WorkspaceToolsPicker
					catalogEmpty={false}
					catalogItems={<span>catalog</span>}
					onSelect={jest.fn()}
					query=""
					type="fragment"
				/>,
			)
		);
	await act(async () => {
		render(<TooltipProvider>{content}</TooltipProvider>);
	});
};

const EMPTY = { panel: "В пространстве пока нет фрагментов", picker: "Нет фрагментов" };

describe.each(["panel", "picker"] as const)("workspace tools in the %s", (where) => {
	beforeEach(() => {
		mockTree.nodes = [];
		mockApi.getTree.mockClear();
	});

	test("show loading, not emptiness, while the tools are cloned", async () => {
		await show(toolsState({ status: "cloning", onDisk: false }), where);

		expect(screen.queryByText(EMPTY[where])).toBeNull();
		expect(screen.queryByTestId("workspace-tools-unavailable")).toBeNull();
		expect(mockApi.getTree).not.toHaveBeenCalled();
	});

	test("keep a tree on screen while the tools update in the background, so the menu around it does not jump", async () => {
		mockTree.nodes = [{ id: "shared", title: "Общие контакты", description: "", selectable: true, children: [] }];
		await show(toolsState(), where);
		expect(screen.getByText("Общие контакты")).toBeTruthy();

		act(() => useWorkspaceToolsStore.getState().setState(null, toolsState({ status: "cloning" })));
		expect(screen.getByText("Общие контакты")).toBeTruthy();
	});

	test("show loading while a reload runs", async () => {
		await show(toolsState(), where, true);

		expect(screen.queryByText(EMPTY[where])).toBeNull();
	});

	test("say they failed and offer to reload when the clone failed", async () => {
		await show(
			toolsState({ status: "error", onDisk: false, error: { kind: "clone", message: "503", seq: 1 } }),
			where,
		);

		expect(screen.getByTestId("workspace-tools-unavailable").textContent).toContain(
			"Не удалось загрузить общие материалы",
		);
		expect(screen.getByTestId("workspace-tools-unavailable").textContent).toContain("503");
		expect(screen.getByText("Загрузить заново")).toBeTruthy();
		expect(screen.queryByText(EMPTY[where])).toBeNull();
	});

	test("still offer to reload when access to the repository was refused", async () => {
		await show(
			toolsState({
				status: "error",
				onDisk: false,
				error: { kind: "clone", message: "401", seq: 1, code: "no-access" },
			}),
			where,
		);

		expect(screen.getByText("Загрузить заново")).toBeTruthy();
	});

	test("say they are not loaded yet when nothing is on disk", async () => {
		await show(toolsState({ status: "absent", onDisk: false }), where);

		expect(screen.getByTestId("workspace-tools-unavailable").textContent).toContain(
			"Общие материалы еще не загружены",
		);
	});

	test("say the workspace has none only when the loaded tree is empty", async () => {
		await show(toolsState(), where);

		expect(screen.getByText(EMPTY[where])).toBeTruthy();
		expect(screen.queryByTestId("workspace-tools-unavailable")).toBeNull();
	});
});

describe("a search in the workspace tab of the panel", () => {
	test("that finds nothing says so the way the catalog tab does", async () => {
		mockTree.nodes = [{ id: "legal", title: "Юридическое", description: "", selectable: true, children: [] }];
		act(() => {
			useWorkspaceToolsStore.setState({ workspace: null, loadingCount: 0 });
			useWorkspaceToolsStore.getState().setState(null, toolsState());
		});
		await act(async () => {
			render(
				<TooltipProvider>
					<WorkspaceToolsPanelContent onQueryChange={jest.fn()} query="qqqq" type="fragment" />
				</TooltipProvider>,
			);
		});

		expect(screen.getByTestId("fragments-empty-state").textContent).toBe("fragments-panel-empty");
	});
});

describe("the workspace tab of the skills panel", () => {
	const showSkills = async (query = "") => {
		act(() => {
			useWorkspaceToolsStore.setState({ workspace: null, loadingCount: 0 });
			useWorkspaceToolsStore.getState().setState(null, toolsState());
		});
		await act(async () => {
			render(
				<TooltipProvider>
					<WorkspaceToolsPanelContent onQueryChange={jest.fn()} query={query} type="skill" />
				</TooltipProvider>,
			);
		});
	};

	test("says the workspace has no skills yet, and how they get there", async () => {
		mockTree.nodes = [];
		await showSkills();

		const empty = screen.getByTestId("agent-skills-empty-state");
		expect(empty.textContent).toContain("В пространстве пока нет скиллов");
		expect(empty.textContent).toContain(
			"Добавьте скиллы в общие материалы, и они появятся во всех каталогах пространства",
		);
	});

	test("searches with the placeholder of the skills panel, and says when nothing is found", async () => {
		mockTree.nodes = [{ id: "style", title: "Стиль компании", description: "", selectable: true, children: [] }];
		await showSkills("qqqq");

		expect(screen.getByPlaceholderText("agent.skills.search-placeholder")).toBeTruthy();
		expect(screen.getByTestId("agent-skills-empty-state").textContent).toBe("list.no-results-found");
	});
});
