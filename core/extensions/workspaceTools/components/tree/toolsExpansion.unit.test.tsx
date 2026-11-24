import { act, fireEvent, render, screen } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ToolsTreeNode } from "../../model/types";
import { WorkspaceToolsPanelContent } from "../panel/WorkspaceToolsPanelContent";
import { WorkspaceToolsPicker } from "../picker/WorkspaceToolsPicker";
import { useWorkspaceToolsStore } from "../store/useWorkspaceToolsStore";
import { toolsState } from "../testUtils/toolsState";

const node = (id: string, title: string, children: ToolsTreeNode[] = []): ToolsTreeNode => ({
	id,
	title,
	description: "",
	selectable: !children.length && id !== "empty",
	children,
});

/** Each test takes its own ids: the folders' state outlives a render, which is the point. */
const tree = (prefix: string): ToolsTreeNode[] => [
	node(`${prefix}-legal`, `${prefix} Юридическое`, [
		node(`${prefix}-requisites`, `${prefix} Реквизиты`),
		node(`${prefix}-archive`, `${prefix} Архив`, [node(`${prefix}-old`, `${prefix} Старый`)]),
	]),
	node("empty", "Пустой фрагмент"),
];

/** A file name is met in both branches, so `intro` and `text` are ids of two rows each; only titles tell them apart. */
const twins = (prefix: string): ToolsTreeNode[] =>
	["A", "B"].map((branch) =>
		node(`${prefix}-${branch}`, `${prefix} ${branch}`, [
			node(`${prefix}-intro`, `${prefix} ${branch} вступление`, [
				node(`${prefix}-text`, `${prefix} ${branch} текст`),
			]),
		]),
	);

const mockTree: { nodes: ToolsTreeNode[] } = { nodes: [] };
const mockApi = {
	getTree: jest.fn(async () => ({ ok: true as const, value: mockTree.nodes })),
	getLink: jest.fn(async (_type: string, id: string) => ({ ok: true as const, value: { pathname: `/tools/${id}` } })),
};
const mockPushPath = jest.fn();

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => "ru",
}));
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));
jest.mock("../api/workspaceToolsApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	DISABLED_STATE: { enabled: false },
	useWorkspaceToolsApi: () => mockApi,
}));

const picker = (query = "", onSelect = jest.fn()) => (
	<TooltipProvider>
		<DropdownMenu open>
			<DropdownMenuTrigger />
			<DropdownMenuContent>
				<WorkspaceToolsPicker
					catalogEmpty={false}
					catalogItems={<span>catalog list</span>}
					onSelect={onSelect}
					query={query}
					type="fragment"
				/>
			</DropdownMenuContent>
		</DropdownMenu>
	</TooltipProvider>
);

const show = async (prefix: string, element: JSX.Element, nodes = tree(prefix)) => {
	mockTree.nodes = nodes;
	act(() => {
		useWorkspaceToolsStore.setState({ workspace: null, loadingCount: 0 });
		useWorkspaceToolsStore.getState().setState(null, toolsState());
	});
	let result: ReturnType<typeof render>;
	await act(async () => {
		result = render(element);
	});
	return result;
};

const item = (title: string) => screen.getByRole("menuitem", { name: title });
const expanded = (element: HTMLElement) => element.getAttribute("aria-expanded");

describe("folders of the workspace tree in the picker", () => {
	test("are all closed at first, as in the navigation of the tools catalog", async () => {
		await show("a", picker());

		expect(expanded(item("a Юридическое"))).toBe("false");
		expect(screen.queryByRole("menuitem", { name: "a Реквизиты" })).toBeNull();
		expect(screen.queryByRole("menuitem", { name: "a Архив" })).toBeNull();
	});

	test("toggle on a click or Enter and leave the menu open, inserting nothing", async () => {
		const onSelect = jest.fn();
		await show("b", picker("", onSelect));

		fireEvent.click(item("b Юридическое"));
		expect(expanded(item("b Юридическое"))).toBe("true");
		expect(item("b Реквизиты")).toBeTruthy();
		expect(expanded(item("b Архив"))).toBe("false");

		item("b Юридическое").focus();
		act(() => {
			fireEvent.keyDown(item("b Юридическое"), { key: "Enter" });
		});
		expect(expanded(item("b Юридическое"))).toBe("false");
		expect(screen.queryByRole("menuitem", { name: "b Реквизиты" })).toBeNull();
		expect(onSelect).not.toHaveBeenCalled();
	});

	test("are neither greyed nor explained as not insertable, unlike an empty tool", async () => {
		await show("c", picker());

		const folder = item("c Юридическое");
		expect(folder.hasAttribute("aria-disabled")).toBe(false);
		expect(folder.hasAttribute("aria-describedby")).toBe(false);
		expect(item("Пустой фрагмент").getAttribute("aria-disabled")).toBe("true");
	});

	test("keep their state when the menu closes and opens again", async () => {
		const first = await show("d", picker());
		fireEvent.click(item("d Юридическое"));
		fireEvent.click(item("d Архив"));
		expect(item("d Старый")).toBeTruthy();
		first.unmount();

		await show("d", picker());
		expect(expanded(item("d Архив"))).toBe("true");
		expect(item("d Старый")).toBeTruthy();
	});

	test("show a nested match under its path during a search, with nothing to toggle, and forget it afterwards", async () => {
		const view = await show("e", picker("Стар"));
		expect(item("e Старый")).toBeTruthy();
		expect(screen.getByText("e Юридическое")).toBeTruthy();
		expect(screen.getByText("e Архив")).toBeTruthy();
		expect(screen.queryByRole("menuitem", { name: "e Юридическое" })).toBeNull();
		expect(screen.queryByRole("menuitem", { name: "e Архив" })).toBeNull();
		expect(screen.getAllByRole("menuitem").filter((row) => row.hasAttribute("aria-expanded"))).toEqual([]);

		await act(async () => {
			view.rerender(picker(""));
		});
		expect(expanded(item("e Юридическое"))).toBe("false");
		expect(screen.queryByRole("menuitem", { name: "e Старый" })).toBeNull();
	});
});

const panel = (query = "") => (
	<TooltipProvider>
		<WorkspaceToolsPanelContent onQueryChange={jest.fn()} query={query} type="fragment" />
	</TooltipProvider>
);

describe("the panel's workspace tree", () => {
	beforeEach(() => mockPushPath.mockClear());

	test("folds a folder by its chevron and opens its tool by its title, in agreement with the picker", async () => {
		const menu = await show("f", picker());
		fireEvent.click(item("f Юридическое"));
		menu.unmount();

		await show("f", panel());
		const chevron = screen.getByRole("button", { name: "collapse" });
		expect(expanded(chevron)).toBe("true");
		expect(screen.getByRole("button", { name: "f Реквизиты" })).toBeTruthy();

		fireEvent.click(chevron);
		expect(expanded(screen.getByRole("button", { name: "expand" }))).toBe("false");
		expect(screen.queryByRole("button", { name: "f Реквизиты" })).toBeNull();

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "f Юридическое" }));
		});
		expect(mockPushPath).toHaveBeenCalledWith("/tools/f-legal");
	});

	test("draws folders during a search without a chevron, their titles still opening the tools", async () => {
		await show("g", panel("Стар"));

		expect(screen.queryByRole("button", { name: /expand|collapse/ })).toBeNull();
		expect(screen.getByRole("button", { name: "g Старый" })).toBeTruthy();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "g Архив" }));
		});
		expect(mockPushPath).toHaveBeenCalledWith("/tools/g-archive");
	});
});

describe("tools with one file name in different folders", () => {
	// React reports rows that share a key nowhere but in the console.
	const sharedKeys = () =>
		jest
			.mocked(console.error)
			.mock.calls.filter(([message]) => String(message).includes("same key"))
			.map(([, key]) => key);

	beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
	afterEach(() => jest.restoreAllMocks());

	test("fold apart in the picker, each a row of its own", async () => {
		await show("h", picker(), twins("h"));
		fireEvent.click(item("h A"));
		fireEvent.click(item("h B"));
		fireEvent.click(item("h A вступление"));

		expect(expanded(item("h A вступление"))).toBe("true");
		expect(item("h A текст")).toBeTruthy();
		expect(expanded(item("h B вступление"))).toBe("false");
		expect(screen.queryByRole("menuitem", { name: "h B текст" })).toBeNull();
		expect(sharedKeys()).toEqual([]);
	});

	test("are drawn by the panel the way the picker left them", async () => {
		const menu = await show("i", picker(), twins("i"));
		fireEvent.click(item("i A"));
		fireEvent.click(item("i B"));
		fireEvent.click(item("i B вступление"));
		fireEvent.click(item("i A"));
		menu.unmount();

		await show("i", panel(), twins("i"));
		expect(screen.queryByRole("button", { name: "i A вступление" })).toBeNull();
		expect(screen.getByRole("button", { name: "i B текст" })).toBeTruthy();
		expect(sharedKeys()).toEqual([]);
	});

	test.each([
		["picker", picker],
		["panel", panel],
	])("are all found by a search in the %s, each a row of its own", async (where, view) => {
		const prefix = `j${where}`;
		await show(prefix, view("текст"), twins(prefix));

		expect(screen.getByText(`${prefix} A текст`)).toBeTruthy();
		expect(screen.getByText(`${prefix} B текст`)).toBeTruthy();
		expect(sharedKeys()).toEqual([]);
	});
});
