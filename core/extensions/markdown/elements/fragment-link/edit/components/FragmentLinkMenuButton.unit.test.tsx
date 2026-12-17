import type PageDataContext from "@core/Context/PageDataContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type { ProviderItemProps } from "@ext/articleProvider/models/types";
import FragmentLinkMenuButton from "@ext/markdown/elements/fragment-link/edit/components/FragmentLinkMenuButton";
import type { ToolsTreeNode, WorkspaceToolsState } from "@ext/workspaceTools";
import { WorkspaceToolsRoot } from "@ext/workspaceTools/components";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";

const mockActionState = { disabled: false, isActive: false };

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));
jest.mock("@core-ui/ContextServices/ButtonStateService/ButtonStateService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { useCurrentAction: () => mockActionState },
}));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { useCheckPermission: () => false },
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

const workspaceTree: ToolsTreeNode[] = [
	{
		id: "legal",
		title: "Юридическое",
		description: "",
		selectable: false,
		children: [{ id: "requisites", title: "Реквизиты", description: "", selectable: true, children: [] }],
	},
	{ id: "empty", title: "Пустой фрагмент", description: "", selectable: false, children: [] },
];

const enabledState: WorkspaceToolsState = {
	enabled: true,
	catalogName: "workspace-tools",
	status: "ready",
	onDisk: true,
	unpublished: 0,
	links: {
		catalog: "/workspace-tools",
		fragments: "/workspace-tools/fragments",
		templates: "/workspace-tools/templates",
	},
};

const disabledState: WorkspaceToolsState = { enabled: false };

const apiUrlCreator = new ApiUrlCreator("", "docs", "docs/a.md");
const pageData = {
	isLogged: true,
	conf: { basePath: "", isReadOnly: false, enterprise: {}, enterpriseCloud: {} },
} as PageDataContext;

const createMockEditor = () => {
	const run = jest.fn();
	const setFragmentLink = jest.fn(() => ({ run }));
	const unsetFragmentLink = jest.fn(() => ({ run }));
	const focus = jest.fn(() => ({ setFragmentLink, unsetFragmentLink }));
	const chain = jest.fn(() => ({ focus }));
	return {
		editor: { isDestroyed: false, chain } as unknown as Editor,
		setFragmentLink,
		unsetFragmentLink,
		run,
	};
};

const serve = ({
	state = enabledState,
	catalogFragments = [{ id: "local-1", title: "Вноситель" }],
	toolsFragments = workspaceTree,
}: {
	state?: WorkspaceToolsState;
	catalogFragments?: ProviderItemProps[];
	toolsFragments?: ToolsTreeNode[];
} = {}) => {
	const requests: string[] = [];
	global.fetch = jest.fn(async (input: RequestInfo | URL) => {
		const url = new URL(String(input), "http://localhost");
		requests.push(url.pathname);
		const value =
			url.pathname === "/api/workspaceTools/getState"
				? state
				: url.pathname === "/api/workspaceTools/getTree"
					? toolsFragments
					: url.pathname === "/api/article/provider/getItemList"
						? catalogFragments
						: null;
		return {
			ok: value !== null,
			status: value !== null ? 200 : 404,
			json: async () => value,
			text: async () => JSON.stringify(value),
		};
	}) as unknown as typeof fetch;
	return requests;
};

const openMenu = async (
	editor: Editor,
	serverOptions?: Parameters<typeof serve>[0],
	{ expectDropdown = true } = {},
) => {
	const requests = serve(serverOptions);
	render(
		<PageDataContextService.Provider value={pageData}>
			<ApiUrlCreatorStoreProvider value={apiUrlCreator}>
				<TooltipProvider>
					<WorkspaceToolsRoot />
					<GlassToolbar>
						<FragmentLinkMenuButton editor={editor} />
					</GlassToolbar>
				</TooltipProvider>
			</ApiUrlCreatorStoreProvider>
		</PageDataContextService.Provider>,
	);

	await waitFor(() => expect(requests).toContain("/api/workspaceTools/getState"));
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});

	const trigger = screen.getByRole("button");
	await act(async () => {
		fireEvent.keyDown(trigger, { key: "Enter" });
	});
	if (expectDropdown) {
		await waitFor(() => expect(requests).toContain("/api/article/provider/getItemList"));
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
	}
};

afterEach(() => {
	mockActionState.disabled = false;
	mockActionState.isActive = false;
});

describe("FragmentLinkMenuButton", () => {
	test("lets the user pick a workspace fragment and passes type and branch to setFragmentLink", async () => {
		const { editor, setFragmentLink } = createMockEditor();
		await openMenu(editor);

		expect(screen.getByTestId("picker-group-catalog").textContent).toContain("Вноситель");
		expect(screen.getByTestId("picker-group-workspace")).toBeTruthy();

		fireEvent.click(screen.getByTestId("workspace-tools-node-legal"));
		fireEvent.click(screen.getByTestId("workspace-tools-node-requisites"));

		expect(setFragmentLink).toHaveBeenCalledWith({ id: "requisites", type: "workspace", branch: "master" });
	});

	test("passes only id when selecting a local catalog fragment", async () => {
		const { editor, setFragmentLink } = createMockEditor();
		await openMenu(editor);

		fireEvent.click(screen.getByRole("menuitem", { name: "Вноситель" }));

		expect(setFragmentLink).toHaveBeenCalledWith({ id: "local-1" });
	});

	test("does not apply an empty workspace fragment", async () => {
		const { editor, setFragmentLink } = createMockEditor();
		await openMenu(editor);

		fireEvent.click(screen.getByTestId("workspace-tools-node-empty"));

		expect(setFragmentLink).not.toHaveBeenCalled();
	});

	test("searches across both catalog and workspace fragments with one query", async () => {
		const { editor, setFragmentLink } = createMockEditor();
		await openMenu(editor);

		const input = screen.getByRole("searchbox");
		fireEvent.change(input, { target: { value: "реквиз" } });

		expect(screen.getByTestId("picker-group-catalog").textContent).toContain("list.no-results-found");
		fireEvent.click(screen.getByTestId("workspace-tools-node-requisites"));

		expect(setFragmentLink).toHaveBeenCalledWith({ id: "requisites", type: "workspace", branch: "master" });
	});

	test("renders Catalog and Workspace group headings with UI Kit group label styling", async () => {
		const { editor } = createMockEditor();
		await openMenu(editor);

		for (const heading of [screen.getByText("Каталог"), screen.getByText("Пространство")]) {
			expect(heading.className).toContain("text-xs");
			expect(heading.className).toContain("font-light");
			expect(heading.className).toContain("text-muted");
			expect(heading.className).toContain("px-2");
			expect(heading.className).toContain("py-1.5");
			expect(heading.className).not.toContain("text-sm");
			expect(heading.className).not.toContain("font-semibold");
		}
	});

	test("shows only the catalog list when workspace tools are disabled", async () => {
		const { editor, setFragmentLink } = createMockEditor();
		await openMenu(editor, { state: disabledState });

		expect(screen.queryByTestId("picker-group-workspace")).toBeNull();
		expect(screen.queryByTestId("picker-group-catalog")).toBeNull();
		fireEvent.click(screen.getByRole("menuitem", { name: "Вноситель" }));
		expect(setFragmentLink).toHaveBeenCalledWith({ id: "local-1" });
	});

	test("shows empty catalog message when workspace tools are disabled and catalog has no fragments", async () => {
		const { editor } = createMockEditor();
		await openMenu(editor, { state: disabledState, catalogFragments: [] });

		expect(screen.getByRole("menuitem", { name: "Нет фрагментов" })).toBeTruthy();
	});

	test("unsets fragment-link when clicked while active", async () => {
		mockActionState.isActive = true;
		const { editor, unsetFragmentLink } = createMockEditor();
		await openMenu(editor, undefined, { expectDropdown: false });

		expect(unsetFragmentLink).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("searchbox")).toBeNull();
	});
});
