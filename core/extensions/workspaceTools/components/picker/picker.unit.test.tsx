import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import type { ToolsTreeNode, WorkspaceToolsState } from "../../model/types";
import { useWorkspaceToolsStore } from "../store/useWorkspaceToolsStore";
import { toolsState } from "../testUtils/toolsState";
import { useToolsExpansionStore } from "../tree/useToolsRows";
import { type ManageItemTools, WorkspaceToolsManage } from "./WorkspaceToolsManage";
import { WorkspaceToolsPicker } from "./WorkspaceToolsPicker";

const tree: ToolsTreeNode[] = [
	{
		id: "legal",
		title: "Юридическое",
		description: "",
		selectable: false,
		children: [
			{ id: "requisites", title: "Реквизиты", description: "", selectable: true, children: [] },
			{ id: "disclaimer", title: "Дисклеймер", description: "", selectable: true, children: [] },
		],
	},
	{ id: "empty", title: "Пустой фрагмент", description: "", selectable: false, children: [] },
];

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
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isDocportal: false, isWeb: true }) }));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { useCheckPermission: () => false },
}));
const mockTree: { nodes: ToolsTreeNode[] } = { nodes: tree };

jest.mock("../api/workspaceToolsApi", () => {
	const api = {
		getTree: () => Promise.resolve({ ok: true, value: mockTree.nodes }),
		getLink: () => Promise.resolve({ ok: true, value: null }),
	};
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		DISABLED_STATE: { enabled: false },
		useWorkspaceToolsApi: () => api,
	};
});

const renderInMenu = async (children: ReactNode) => {
	await act(async () => {
		render(
			<TooltipProvider>
				<DropdownMenu open>
					<DropdownMenuTrigger />
					<DropdownMenuContent>{children}</DropdownMenuContent>
				</DropdownMenu>
			</TooltipProvider>,
		);
	});
};

const setState = (state: WorkspaceToolsState = toolsState()) =>
	act(() => useWorkspaceToolsStore.getState().setState(null, state));

afterEach(() => {
	mockTree.nodes = tree;
	act(() => useToolsExpansionStore.setState({ opened: { fragment: {}, template: {}, skill: {} } }));
});

describe("WorkspaceToolsPicker", () => {
	test("leaves the catalog list alone while the feature is off", async () => {
		setState({ enabled: false });
		await renderInMenu(
			<WorkspaceToolsPicker
				catalogEmpty={false}
				catalogItems={<span>catalog list</span>}
				onSelect={jest.fn()}
				query=""
				type="fragment"
			/>,
		);

		expect(screen.getByText("catalog list")).toBeTruthy();
		expect(screen.queryByTestId("picker-group-workspace")).toBeNull();
	});

	test("searches both groups with one query and inserts only selectable tools", async () => {
		setState();
		const onSelect = jest.fn();
		await renderInMenu(
			<WorkspaceToolsPicker
				catalogEmpty={false}
				catalogItems={<span>catalog list</span>}
				onSelect={onSelect}
				query="дискл"
				type="fragment"
			/>,
		);

		expect(screen.getByTestId("picker-group-catalog").textContent).toContain("catalog list");
		expect(screen.getByText("Юридическое")).toBeTruthy();
		expect(screen.queryByRole("menuitem", { name: "Юридическое" })).toBeNull();
		expect(screen.getByTestId("workspace-tools-node-disclaimer")).toBeTruthy();
		expect(screen.queryByTestId("workspace-tools-node-requisites")).toBeNull();
		expect(screen.queryByTestId("workspace-tools-node-empty")).toBeNull();

		fireEvent.click(screen.getByTestId("workspace-tools-node-legal"));
		expect(onSelect).not.toHaveBeenCalled();

		fireEvent.click(screen.getByTestId("workspace-tools-node-disclaimer"));
		expect(onSelect).toHaveBeenCalledWith({ id: "disclaimer", type: "workspace", branch: "master" }, "Дисклеймер");
	});
});

describe("WorkspaceToolsManage", () => {
	const catalogItem = (tools?: ManageItemTools) => (
		<span data-testid="manage-fragments">
			{tools ? "Управление фрагментами с общими материалами" : "Управление фрагментами"}
			{tools?.indicator}
		</span>
	);

	test("keeps the catalog item as it was while the feature is off", async () => {
		setState({ enabled: false });
		await renderInMenu(<WorkspaceToolsManage catalogItem={catalogItem} />);

		expect(screen.getByTestId("manage-fragments").textContent).toBe("Управление фрагментами");
	});

	test("is one item, without a dot while nothing is unpublished", async () => {
		setState(toolsState({ unpublished: 0 }));
		await renderInMenu(<WorkspaceToolsManage catalogItem={catalogItem} />);

		expect(screen.getAllByTestId("manage-fragments")).toHaveLength(1);
		expect(screen.getByTestId("manage-fragments").textContent).toBe("Управление фрагментами с общими материалами");
		expect(screen.queryByTestId("workspace-tools-unpublished-dot")).toBeNull();
	});

	test("puts the dot on that item, and its tooltip names no number and fits fragments and templates alike", async () => {
		setState(toolsState({ unpublished: 3 }));
		await renderInMenu(<WorkspaceToolsManage catalogItem={catalogItem} />);

		const dot = screen.getByTestId("workspace-tools-unpublished-dot");
		expect(screen.getByTestId("manage-fragments").contains(dot)).toBe(true);
		await act(async () => {
			fireEvent.focus(dot);
		});
		const [tooltip] = await screen.findAllByText(/В общих материалах \(/);
		expect(tooltip.textContent).toContain("(шаблоны, фрагменты, скиллы и др.) есть неопубликованные изменения.");
		expect(tooltip.textContent).not.toMatch(/\d/);
	});
});

describe("the two groups of the picker", () => {
	test("name an empty catalog group the way the template list names it", async () => {
		setState();
		await renderInMenu(
			<WorkspaceToolsPicker catalogEmpty catalogItems={false} onSelect={jest.fn()} query="" type="fragment" />,
		);

		expect(screen.getByTestId("picker-group-catalog").textContent).toContain("Нет фрагментов");
		expect(screen.getByTestId("workspace-tools-node-legal")).toBeTruthy();
	});

	test("give way to one row, without headers, when both are empty", async () => {
		mockTree.nodes = [];
		setState();
		await renderInMenu(
			<WorkspaceToolsPicker catalogEmpty catalogItems={false} onSelect={jest.fn()} query="" type="template" />,
		);

		await waitFor(() => expect(screen.queryByTestId("picker-group-workspace")).toBeNull());
		expect(screen.queryByTestId("picker-group-catalog")).toBeNull();
		expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Нет шаблонов"]);
	});

	test("stay when only the workspace is empty", async () => {
		mockTree.nodes = [];
		setState();
		await renderInMenu(
			<WorkspaceToolsPicker
				catalogEmpty={false}
				catalogItems={<span>catalog list</span>}
				onSelect={jest.fn()}
				query=""
				type="template"
			/>,
		);

		expect(screen.getByTestId("picker-group-catalog").textContent).toContain("catalog list");
		expect(screen.getByTestId("picker-group-workspace").textContent).toContain("Нет шаблонов");
	});
});

describe("a search in the picker", () => {
	test("that finds nothing in either group is one row, without group labels", async () => {
		setState();
		await renderInMenu(
			<WorkspaceToolsPicker
				catalogEmpty={false}
				catalogItems={<span>nothing in the catalog</span>}
				catalogNotFound
				onSelect={jest.fn()}
				query="zzzz"
				type="template"
			/>,
		);

		expect(screen.getAllByText("list.no-results-found")).toHaveLength(1);
		expect(screen.queryByTestId("picker-group-catalog")).toBeNull();
		expect(screen.queryByTestId("picker-group-workspace")).toBeNull();
		expect(screen.queryAllByRole("menuitem")).toHaveLength(0);
	});

	test("that finds nothing only in the workspace says so the way the catalog group does", async () => {
		setState();
		await renderInMenu(
			<WorkspaceToolsPicker
				catalogEmpty={false}
				catalogItems={<span>catalog list</span>}
				onSelect={jest.fn()}
				query="zzzz"
				type="fragment"
			/>,
		);

		const workspace = screen.getByTestId("picker-group-workspace");
		expect(workspace.textContent).toContain("list.no-results-found");
		expect(within(workspace).queryAllByRole("menuitem")).toHaveLength(0);
	});
});

describe("the picker's list", () => {
	test("keeps Reload of tools that failed to load outside the part that scrolls", async () => {
		setState(toolsState({ status: "error", onDisk: false, error: { kind: "clone", message: "503", seq: 1 } }));
		await renderInMenu(
			<WorkspaceToolsPicker
				catalogEmpty={false}
				catalogItems={<span>catalog list</span>}
				onSelect={jest.fn()}
				query=""
				type="fragment"
			/>,
		);

		const list = screen.getByTestId("picker-list");
		expect(list.textContent).toContain("Не удалось загрузить общие материалы");
		expect(list.contains(screen.getByRole("menuitem", { name: "Загрузить заново" }))).toBe(false);
	});

	test("lets the keyboard reach a tool that cannot be inserted, and tells why", async () => {
		setState();
		const onSelect = jest.fn();
		await renderInMenu(
			<WorkspaceToolsPicker
				catalogEmpty={false}
				catalogItems={<span>catalog list</span>}
				onSelect={onSelect}
				query=""
				type="fragment"
			/>,
		);

		// The closed folder, then the empty tool: a disabled item would be skipped, and focus would stop short.
		const empty = screen.getByRole("menuitem", { name: "Пустой фрагмент" });
		// The menu moves the focus on the next tick, as it does for a real key.
		const pressArrowDown = () =>
			act(async () => {
				fireEvent.keyDown(document.activeElement ?? document.body, { key: "ArrowDown" });
				await new Promise((resolve) => setTimeout(resolve, 0));
			});
		await pressArrowDown();
		await pressArrowDown();
		expect(document.activeElement).toBe(empty);
		expect(empty.getAttribute("aria-disabled")).toBe("true");
		expect(
			screen.getByRole("menuitem", { name: "Пустой фрагмент", description: "Нельзя вставить пустой фрагмент" }),
		).toBe(empty);

		act(() => {
			fireEvent.keyDown(empty, { key: "Enter" });
		});
		fireEvent.click(empty);
		expect(onSelect).not.toHaveBeenCalled();
	});
});

describe("a tool that cannot be inserted", () => {
	const renderPicker = () =>
		renderInMenu(
			<WorkspaceToolsPicker
				catalogEmpty={false}
				catalogItems={<span>catalog list</span>}
				onSelect={jest.fn()}
				query=""
				type="fragment"
			/>,
		);

	test("says why under its title, which is also its description, with no tooltip of its own", async () => {
		setState();
		await renderPicker();

		const empty = screen.getByRole("menuitem", {
			name: "Пустой фрагмент",
			description: "Нельзя вставить пустой фрагмент",
		});
		expect(within(empty).getByText("Нельзя вставить пустой фрагмент")).toBeTruthy();
		await act(async () => {
			empty.focus();
			fireEvent.pointerMove(empty);
		});
		expect(screen.queryByRole("tooltip")).toBeNull();
	});

	test("keeps a long title readable in the title's own tooltip", async () => {
		const title = "Пустой фрагмент с очень длинным названием, которое не помещается в меню";
		mockTree.nodes = [{ id: "long", title, description: "", selectable: false, children: [] }];
		setState();
		await renderPicker();

		const titleText = within(screen.getByTestId("workspace-tools-node-long")).getByText(title);
		Object.defineProperties(titleText, { scrollWidth: { value: 600 }, offsetWidth: { value: 200 } });
		fireEvent.pointerMove(titleText);

		expect((await screen.findByRole("tooltip", {}, { timeout: 2000 })).textContent).toBe(title);
	});
});

describe("the manage item with unpublished changes", () => {
	const catalogItem = (tools?: ManageItemTools) => (
		<DropdownMenuItem aria-describedby={tools?.describedBy}>
			Управление фрагментами
			{tools?.indicator}
		</DropdownMenuItem>
	);

	test("describes the dot to a keyboard user who cannot hover it", async () => {
		setState(toolsState({ unpublished: 2 }));
		await renderInMenu(<WorkspaceToolsManage catalogItem={catalogItem} />);

		const item = screen.getByRole("menuitem", {
			description: /В общих материалах \(/,
		});
		expect(item.textContent).toBe("Управление фрагментами");
	});

	test("describes nothing while nothing is unpublished", async () => {
		setState(toolsState({ unpublished: 0 }));
		await renderInMenu(<WorkspaceToolsManage catalogItem={catalogItem} />);

		expect(screen.getByRole("menuitem").hasAttribute("aria-describedby")).toBe(false);
	});
});

describe("the picker of workspace skills", () => {
	const renderSkillsPicker = (catalogEmpty: boolean, onSelect = jest.fn()) =>
		renderInMenu(
			<WorkspaceToolsPicker
				catalogEmpty={catalogEmpty}
				catalogItems={!catalogEmpty && <span>catalog list</span>}
				onSelect={onSelect}
				query=""
				type="skill"
			/>,
		);

	test("says in the words of a skill why an empty one cannot be attached, and does not attach it", async () => {
		mockTree.nodes = [{ id: "draft", title: "Черновик", description: "", selectable: false, children: [] }];
		setState();
		const onSelect = jest.fn();
		await renderSkillsPicker(false, onSelect);

		const empty = screen.getByRole("menuitem", {
			name: "Черновик",
			description: "Нельзя подключить пустой скилл",
		});
		fireEvent.click(empty);

		expect(onSelect).not.toHaveBeenCalled();
	});

	test("is one row saying there are no skills when neither group has any", async () => {
		mockTree.nodes = [];
		setState();
		await renderSkillsPicker(true);

		await waitFor(() => expect(screen.queryByTestId("picker-group-workspace")).toBeNull());
		expect(screen.queryByTestId("picker-group-catalog")).toBeNull();
		expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Нет скиллов"]);
	});

	test("keeps a section closed until it is clicked, though the fragments section of that name is open", async () => {
		mockTree.nodes = [
			{
				id: "releases",
				title: "Релизы",
				description: "",
				selectable: false,
				children: [{ id: "note", title: "Заметка о релизе", description: "", selectable: true, children: [] }],
			},
		];
		setState();
		act(() =>
			useToolsExpansionStore.setState({ opened: { fragment: { "/releases": true }, template: {}, skill: {} } }),
		);
		const onSelect = jest.fn();
		await renderSkillsPicker(false, onSelect);
		expect(screen.getByRole("menuitem", { name: "Релизы" }).getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByTestId("workspace-tools-node-note")).toBeNull();

		fireEvent.click(screen.getByRole("menuitem", { name: "Релизы" }));

		expect(onSelect).not.toHaveBeenCalled();
		expect(screen.getByRole("menuitem", { name: "Релизы" }).getAttribute("aria-expanded")).toBe("true");
		fireEvent.click(screen.getByTestId("workspace-tools-node-note"));
		expect(onSelect).toHaveBeenCalledWith({ id: "note", type: "workspace", branch: "master" }, "Заметка о релизе");
	});
});
