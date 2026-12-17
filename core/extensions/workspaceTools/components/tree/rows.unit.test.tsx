import type { MaterialUsagesState } from "@ext/markdown/elements/fragment/edit/components/Tab/useMaterialUsages";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ToolsTreeNode, ToolsType } from "../../model/types";
import { WorkspaceToolsPanelContent } from "../panel/WorkspaceToolsPanelContent";
import { UnpublishedDot } from "../picker/UnpublishedDot";
import { useWorkspaceToolsStore } from "../store/useWorkspaceToolsStore";
import { toolsState } from "../testUtils/toolsState";
import { disabledReason } from "./disabledReason";
import { useToolsExpansionStore } from "./useToolsRows";

const labelOf = (button: HTMLElement) =>
	document.getElementById(button.getAttribute("aria-labelledby") ?? "")?.textContent ?? button.textContent;

const node = (id: string, title: string, selectable: boolean, children: ToolsTreeNode[] = []): ToolsTreeNode => ({
	id,
	title,
	description: "",
	selectable,
	material: children.length
		? undefined
		: { kind: "fragment", owner: "published-tools", path: `published/fragments/${id}.md` },
	children,
});

const tree = [
	node("legal", "Юридическое", false, [node("requisites", "Реквизиты", true)]),
	node("empty", "Пусто", false),
];

const mockApi = {
	getTree: jest.fn(async () => ({ ok: true as const, value: tree })),
	getLink: jest.fn(async (_type: string, _id: string) => ({
		ok: true as const,
		value: { pathname: "/tools/legal/requisites" },
	})),
};
const mockPushPath = jest.fn();
const mockUsages = jest.fn(
	(_open: boolean, _request: unknown): MaterialUsagesState => ({
		groups: [],
		status: "complete",
		failedCatalogs: [],
	}),
);

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({ catalogName: "docs" }),
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { current: () => ({ path: "/workspace" }) },
}));
jest.mock("@ext/markdown/elements/fragment/edit/components/Tab/useMaterialUsages", () => ({
	useMaterialUsages: (open: boolean, request: unknown) => mockUsages(open, request),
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
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));
jest.mock("../api/workspaceToolsApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	DISABLED_STATE: { enabled: false },
	useWorkspaceToolsApi: () => mockApi,
}));

const renderPanel = async (query = "", type: ToolsType = "fragment") => {
	act(() => {
		useToolsExpansionStore.setState({ opened: { fragment: {}, template: {}, skill: {} } });
		useWorkspaceToolsStore.setState({ workspace: null, loadingCount: 0 });
		useWorkspaceToolsStore.getState().setState(null, toolsState());
	});
	await act(async () => {
		render(
			<TooltipProvider>
				<WorkspaceToolsPanelContent onQueryChange={jest.fn()} query={query} type={type} />
			</TooltipProvider>,
		);
	});
};

const rowOf = (id: string) => screen.getByTestId(`workspace-tools-node-${id}`);

describe("rows of the workspace tree in the panel", () => {
	beforeEach(() => jest.clearAllMocks());

	test("the chevron of a folder opens and closes it, closed at first", async () => {
		await renderPanel();
		expect(screen.queryByTestId("workspace-tools-node-requisites")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "expand" }));
		expect(screen.getByTestId("workspace-tools-node-requisites")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "collapse" }));
		expect(screen.queryByTestId("workspace-tools-node-requisites")).toBeNull();
	});

	test("a search shows matches inside closed folders", async () => {
		await renderPanel("Рекв");

		expect(screen.getByTestId("workspace-tools-node-requisites")).toBeTruthy();
	});

	test("a tool's title opens the tool, like Edit", async () => {
		await renderPanel();
		fireEvent.click(screen.getByRole("button", { name: "expand" }));

		await act(async () => {
			fireEvent.click(rowOf("requisites"));
		});
		expect(mockPushPath).toHaveBeenCalledWith("/tools/legal/requisites");
	});

	test("a folder's title opens the folder, a tool with its own text", async () => {
		await renderPanel();

		await act(async () => {
			fireEvent.click(rowOf("legal"));
		});
		expect(mockApi.getLink).toHaveBeenCalledWith("fragment", "legal");
		expect(mockPushPath).toHaveBeenCalled();
		expect(screen.queryByTestId("workspace-tools-node-requisites")).toBeNull();
	});
});

describe("the keyboard in the workspace tree of the panel", () => {
	beforeEach(() => jest.clearAllMocks());

	test("reaches a folder's chevron and every title as real buttons, in reading order", async () => {
		await renderPanel();
		const chevron = screen.getByRole("button", { name: "expand" });
		fireEvent.click(chevron);
		expect(chevron.getAttribute("aria-expanded")).toBe("true");
		expect(chevron.getAttribute("aria-label")).toBe("collapse");

		// A native button takes Tab, Enter and Space by itself; none of them is taken out of the tab order.
		const buttons = screen.getAllByRole("button");
		expect(buttons.map((button) => button.getAttribute("aria-label") ?? labelOf(button))).toEqual([
			"collapse",
			"Юридическое",
			"Реквизиты",
			"actions",
			"Пусто",
			"actions",
		]);
		for (const button of buttons) {
			expect(button.tagName).toBe("BUTTON");
			expect(button.getAttribute("type")).toBe("button");
			expect(button.tabIndex).toBe(0);
		}
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Реквизиты" }));
		});
		expect(mockPushPath).toHaveBeenCalledWith("/tools/legal/requisites");
	});

	test("reaches the actions of files while structural folders keep their chevron", async () => {
		await renderPanel();

		expect(
			within(screen.getByTestId("workspace-tools-row-legal")).queryByRole("button", { name: "actions" }),
		).toBeNull();
		expect(
			screen.getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? labelOf(button)),
		).toEqual(["expand", "Юридическое", "Пусто", "actions"]);
	});
});

describe("material usage actions", () => {
	beforeEach(() => jest.clearAllMocks());

	test.each(["pointer", "keyboard"])(
		"opens an empty file's usages by %s without opening its article",
		async (input) => {
			await renderPanel();
			const actions = within(screen.getByTestId("workspace-tools-row-empty")).getByRole("button", {
				name: "actions",
			});
			actions.focus();
			if (input === "pointer")
				fireEvent(actions, new MouseEvent("pointerdown", { bubbles: true, button: 0, ctrlKey: false }));
			else fireEvent.keyDown(actions, { key: "Enter" });
			const usage = await screen.findByRole("menuitem", { name: "view-usage" });
			if (input === "pointer") fireEvent.click(usage);
			else fireEvent.keyDown(usage, { key: "ArrowRight" });
			await screen.findByText("fragment-no-usages");
			expect(mockUsages).toHaveBeenLastCalledWith(true, {
				material: tree[1].material,
				selectionReference: { kind: "fragment", id: "empty", scope: "workspace", lookedUpIn: "docs" },
				coverage: { type: "workspace" },
				workspacePath: "/workspace",
			});
			expect(mockApi.getLink).not.toHaveBeenCalled();
			expect(mockPushPath).not.toHaveBeenCalled();
			expect(screen.queryByTestId("workspace-tools-node-requisites")).toBeNull();
		},
	);

	test("passes the selected template identity separately from its workspace lookup", async () => {
		const template = {
			...node("empty", "Пустой шаблон", false),
			material: {
				kind: "template" as const,
				owner: "working-tools",
				path: ".workspace/tools/templates/empty.md",
			},
		};
		mockApi.getTree.mockResolvedValueOnce({ ok: true, value: [template] });
		await renderPanel("", "template");
		fireEvent.keyDown(screen.getByRole("button", { name: "actions" }), { key: "Enter" });
		fireEvent.keyDown(await screen.findByRole("menuitem", { name: "view-usage" }), { key: "ArrowRight" });
		await waitFor(() =>
			expect(mockUsages).toHaveBeenLastCalledWith(
				true,
				expect.objectContaining({
					material: template.material,
					selectionReference: { kind: "template", id: "empty", scope: "workspace", lookedUpIn: "docs" },
				}),
			),
		);
		expect(mockApi.getLink).not.toHaveBeenCalled();
	});

	test("keeps matching ids at separate paths and returns focus after closing actions", async () => {
		const twins = [
			{
				...node("same", "Первый", false),
				material: {
					kind: "fragment" as const,
					owner: "published-tools",
					path: "published/fragments/first/same.md",
				},
			},
			{
				...node("same", "Второй", false),
				material: {
					kind: "fragment" as const,
					owner: "working-tools",
					path: ".workspace/tools/fragments/second/same.md",
				},
			},
		];
		mockApi.getTree.mockResolvedValueOnce({ ok: true, value: twins });
		await renderPanel();
		for (const [index, actions] of screen.getAllByRole("button", { name: "actions" }).entries()) {
			actions.focus();
			fireEvent.keyDown(actions, { key: "Enter" });
			fireEvent.keyDown(await screen.findByRole("menuitem", { name: "view-usage" }), { key: "ArrowRight" });
			await waitFor(() =>
				expect(mockUsages).toHaveBeenLastCalledWith(
					true,
					expect.objectContaining({ material: twins[index].material }),
				),
			);
			fireEvent.keyDown(screen.getByText("fragment-no-usages"), { key: "Escape" });
			await waitFor(() => expect(document.activeElement).toBe(actions));
		}
		expect(mockApi.getLink).not.toHaveBeenCalled();
		expect(mockPushPath).not.toHaveBeenCalled();
	});

	test("keeps skill rows and empty structural folders without usage actions", async () => {
		mockApi.getTree.mockResolvedValueOnce({
			ok: true,
			value: [
				{ ...node("skill", "Skill", true), material: undefined },
				{ ...node("folder", "Folder", false), material: undefined },
			],
		});
		await renderPanel("", "skill");
		expect(screen.queryByRole("button", { name: "actions" })).toBeNull();
	});
});

describe("the panel, which manages tools rather than inserts them,", () => {
	test("shows an empty tool and a folder like any other row, with no reason they cannot be inserted", async () => {
		await renderPanel();

		for (const id of ["legal", "empty"]) {
			const row = rowOf(id);
			expect(row.closest("[aria-disabled]")).toBeNull();
			await act(async () => {
				row.focus();
				fireEvent.pointerMove(row);
			});
		}
		expect(screen.queryByText("Нельзя вставить пустой фрагмент")).toBeNull();
		expect(screen.queryByText(/Нельзя вставить фрагмент, у которого/)).toBeNull();
	});
});

describe("a row of the workspace tree in the panel", () => {
	test("is the catalog's row: one button named by the title, with no indent while no folder needs a chevron", async () => {
		mockApi.getTree.mockResolvedValueOnce({ ok: true, value: [node("shared", "Контакты", true)] });
		await renderPanel();

		const open = screen.getByRole("button", { name: "Контакты" });
		expect(open).toBe(rowOf("shared"));
		expect(screen.getByTestId("workspace-tools-row-shared").firstElementChild).toBe(open);
	});

	test("says, in the language of the tools, that a tool without text has none", async () => {
		await renderPanel();

		expect(screen.getByRole("button", { name: "Пусто", description: "Нет содержимого" })).toBe(rowOf("empty"));
	});

	test("keeps the leaves of a tree with folders in line with the folder titles", async () => {
		await renderPanel();

		expect(screen.getByTestId("workspace-tools-row-empty").firstElementChild).not.toBe(rowOf("empty"));
	});
});

describe("why a tool cannot be inserted", () => {
	test("names an empty tool, and nothing for one that can be inserted", () => {
		expect(disabledReason(tree[1], "fragment")).toBe("Нельзя вставить пустой фрагмент");
		expect(disabledReason(tree[1], "template")).toBe("Нельзя выбрать пустой шаблон");
		expect(disabledReason(tree[0].children[0], "fragment")).toBeNull();
	});
});

describe("the unpublished-changes dot", () => {
	test("tells assistive technology that something is unpublished", () => {
		render(
			<TooltipProvider>
				<UnpublishedDot />
			</TooltipProvider>,
		);

		expect(screen.getByRole("img", { name: "Неопубликованные изменения" })).toBeTruthy();
	});
});
