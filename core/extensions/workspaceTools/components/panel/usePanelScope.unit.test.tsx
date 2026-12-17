import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { useState } from "react";
import type { ToolsTreeNode, WorkspaceToolsState } from "../../model/types";
import { useWorkspaceToolsStore } from "../store/useWorkspaceToolsStore";
import { usePanelScope } from "./usePanelScope";

const tree: ToolsTreeNode[] = [
	{
		id: "legal",
		title: "Юридическое",
		description: "",
		selectable: false,
		children: [{ id: "requisites", title: "Реквизиты", description: "", selectable: true, children: [] }],
	},
	{ id: "empty", title: "Пустой фрагмент", description: "", selectable: false, children: [] },
];

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => "ru",
}));
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));
jest.mock("../api/workspaceToolsApi", () => {
	const api = {
		getTree: () => Promise.resolve({ ok: true, value: tree }),
		getLink: () => Promise.resolve({ ok: true, value: null }),
	};
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		DISABLED_STATE: { enabled: false },
		useWorkspaceToolsApi: () => api,
	};
});

const enabledState: WorkspaceToolsState = {
	enabled: true,
	catalogName: "workspace-tools",
	status: "ready",
	onDisk: true,
	unpublished: 0,
	links: { catalog: "/tools", fragments: "/tools/fragments", templates: "/tools/templates" },
};

const Panel = ({ onSwitch, workspaceOnly }: { onSwitch: () => void; workspaceOnly?: boolean }) => {
	const [query, setQuery] = useState("");
	const scope = usePanelScope(
		"fragment",
		() => {
			setQuery("");
			onSwitch();
		},
		workspaceOnly ? { workspaceOnly } : undefined,
	);

	return (
		<TooltipProvider>
			<div data-scope={scope.value} data-testid="panel">
				{scope.switcher}
				{scope.content ?? (
					<input
						data-testid="catalog-search"
						onChange={(event) => setQuery(event.target.value)}
						value={query}
					/>
				)}
			</div>
		</TooltipProvider>
	);
};

const switchTo = async (scope: "catalog" | "workspace") => {
	await act(async () => {
		fireEvent.mouseDown(screen.getByTestId(`panel-scope-${scope}`));
	});
};

const workspaceSearch = () => screen.getByPlaceholderText<HTMLInputElement>("fragments-panel-search");

beforeEach(() => act(() => useWorkspaceToolsStore.getState().setState(null, enabledState)));

describe("usePanelScope", () => {
	test("offers no switcher while the feature is off", () => {
		act(() => useWorkspaceToolsStore.getState().setState(null, { enabled: false }));
		render(<Panel onSwitch={jest.fn()} />);

		expect(screen.queryByTestId("panel-scope-workspace")).toBeNull();
		expect(screen.getByTestId("panel").dataset.scope).toBe("catalog");
	});

	test("clears both searches on every switch", async () => {
		const onSwitch = jest.fn();
		render(<Panel onSwitch={onSwitch} />);

		fireEvent.change(screen.getByTestId("catalog-search"), { target: { value: "реквизиты" } });
		await switchTo("workspace");
		expect(onSwitch).toHaveBeenCalledTimes(1);
		expect(workspaceSearch().value).toBe("");

		fireEvent.change(workspaceSearch(), { target: { value: "дискл" } });
		await switchTo("catalog");
		expect(onSwitch).toHaveBeenCalledTimes(2);
		expect(screen.getByTestId<HTMLInputElement>("catalog-search").value).toBe("");

		await switchTo("workspace");
		expect(workspaceSearch().value).toBe("");
	});

	test("shows the workspace tree, where every node is a row that opens, empty and parent ones too", async () => {
		render(<Panel onSwitch={jest.fn()} />);
		await switchTo("workspace");

		expect(await screen.findByTestId("workspace-tools-tree")).toBeTruthy();
		for (const title of ["Юридическое", "Пустой фрагмент"])
			expect(screen.getByRole("button", { name: title }).hasAttribute("aria-disabled")).toBe(false);
	});

	test("shows only the workspace tree without a switcher in workspace-only mode", async () => {
		render(<Panel onSwitch={jest.fn()} workspaceOnly />);

		expect(screen.getByTestId("panel").dataset.scope).toBe("workspace");
		expect(screen.queryByTestId("panel-scope-catalog")).toBeNull();
		expect(screen.queryByTestId("panel-scope-workspace")).toBeNull();
		expect(await screen.findByTestId("workspace-tools-tree")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Юридическое" })).toBeTruthy();
	});
});
