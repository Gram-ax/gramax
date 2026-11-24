import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ToolsTreeNode } from "../../model/types";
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

const renderPanel = async (query = "") => {
	act(() => {
		useToolsExpansionStore.setState({ opened: { fragment: {}, template: {}, skill: {} } });
		useWorkspaceToolsStore.setState({ workspace: null, loadingCount: 0 });
		useWorkspaceToolsStore.getState().setState(null, toolsState());
	});
	await act(async () => {
		render(
			<TooltipProvider>
				<WorkspaceToolsPanelContent onQueryChange={jest.fn()} query={query} type="fragment" />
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
			"Пусто",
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

	test("meets no hidden per-row menu on the way", async () => {
		await renderPanel();

		expect(screen.queryByRole("button", { name: "Действия" })).toBeNull();
		expect(
			screen.getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? labelOf(button)),
		).toEqual(["expand", "Юридическое", "Пусто"]);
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
