import { AGENT_SKILLS_PANEL_ID } from "@ext/agent/components/types/constants";
import type { ToolsTreeNode, WorkspaceToolsState } from "@ext/workspaceTools";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import { serve } from "../../testUtils/fakeServer";
import {
	AppStand,
	disabledTools,
	enabledTools,
	skillNode,
	toolsRoutes,
	toolsStateLoaded,
} from "../../testUtils/workspaceToolsStand";
import { AgentSkillsPanel } from "./AgentSkillsPanel";

const mockPushPath = jest.fn();

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { useCheckPermission: () => false },
}));

const workspaceSkills: ToolsTreeNode[] = [
	skillNode("company-style", "Company style", { description: "Use it when you write documentation." }),
	skillNode("draft", "Draft", { selectable: false }),
];

const slots: HTMLElement[] = [];

type Stand = { state?: WorkspaceToolsState; inWorkspace?: ToolsTreeNode[]; workspaceOnly?: boolean };

const openSkillsPanel = async ({
	state = enabledTools(),
	inWorkspace = workspaceSkills,
	workspaceOnly = false,
}: Stand = {}) => {
	const server = serve({
		...toolsRoutes({
			state,
			skills: inWorkspace,
			links: { "company-style": "/workspace-tools/skills/company-style" },
		}),
		"/api/article/provider/getItemList": () => [{ id: "release-note", title: "Release note" }],
		"/api/article/provider/getFileContent": () => "Use it when asked for a release note.",
	});

	const header = document.createElement("div");
	const content = document.createElement("div");
	document.body.append(header, content);
	slots.push(header, content);
	act(() => {
		const panels = useFloatingPanelStore.getState();
		panels.registerPanel({ id: AGENT_SKILLS_PANEL_ID, title: "Skills" });
		panels.setPanelSlot(AGENT_SKILLS_PANEL_ID, "header", header);
		panels.setPanelSlot(AGENT_SKILLS_PANEL_ID, "content", content);
		panels.setIsOpen(AGENT_SKILLS_PANEL_ID, true);
	});

	render(
		<AppStand>
			<AgentSkillsPanel workspaceOnly={workspaceOnly} />
		</AppStand>,
	);
	await toolsStateLoaded(server);
	if (!workspaceOnly) await screen.findByText("Release note");

	return server;
};

const switchTo = (scope: "catalog" | "workspace") =>
	act(async () => {
		fireEvent.mouseDown(screen.getByTestId(`panel-scope-${scope}`));
	});

const searchField = () => screen.getByPlaceholderText<HTMLInputElement>("Search skills...");
const typeInSearch = (query: string) =>
	act(async () => void fireEvent.change(searchField(), { target: { value: query } }));

beforeEach(() => {
	mockPushPath.mockClear();
	act(() => useFloatingPanelStore.setState(useFloatingPanelStore.getInitialState(), true));
});

afterEach(() => {
	for (const slot of slots.splice(0)) slot.remove();
});

describe("the skills panel in a workspace with shared materials", () => {
	test("opens on the catalog skills, with the scope switcher and the create button", async () => {
		const server = await openSkillsPanel();

		expect(screen.getByTestId("panel-scope-catalog").textContent).toBe("Catalog");
		expect(screen.getByTestId("panel-scope-workspace").textContent).toBe("Workspace");
		expect(screen.getByTestId("create-agent-skill")).toBeTruthy();
		expect(screen.getAllByTestId("agent-skill-row")).toHaveLength(1);
		expect(server.to("/api/workspaceTools/getTree")).toEqual([]);
		expect(server.unrouted).toEqual([]);
	});

	test("shows the workspace skills read-only in the Workspace scope: no create button, no row actions", async () => {
		await openSkillsPanel();
		expect(screen.getByRole("button", { name: "Actions" })).toBeTruthy();

		await switchTo("workspace");

		expect(await screen.findByTestId("workspace-tools-tree")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Company style" })).toBeTruthy();
		expect(screen.getByText("Use it when you write documentation.")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Draft" })).toBeTruthy();
		expect(screen.queryByTestId("create-agent-skill")).toBeNull();
		expect(screen.queryByRole("button", { name: "Actions" })).toBeNull();
		expect(screen.queryByTestId("agent-skill-row")).toBeNull();
		expect(screen.queryByText("Release note")).toBeNull();
	});

	test("brings the create button and the catalog skills back in the Catalog scope", async () => {
		await openSkillsPanel();
		await switchTo("workspace");
		await screen.findByTestId("workspace-tools-tree");

		await switchTo("catalog");

		expect(screen.getByTestId("create-agent-skill")).toBeTruthy();
		expect(screen.getAllByTestId("agent-skill-row")).toHaveLength(1);
		expect(screen.getByText("Release note")).toBeTruthy();
		expect(screen.queryByTestId("workspace-tools-tree")).toBeNull();
		expect(screen.queryByText("Company style")).toBeNull();
	});

	test("clears the search field on every switch of the scope", async () => {
		await openSkillsPanel();

		await typeInSearch("release");
		await switchTo("workspace");
		await screen.findByTestId("workspace-tools-tree");
		expect(searchField().value).toBe("");

		await typeInSearch("style");
		await switchTo("catalog");
		expect(searchField().value).toBe("");
		expect(screen.getByText("Release note")).toBeTruthy();
	});

	test("searches only the scope on screen", async () => {
		await openSkillsPanel();
		await switchTo("workspace");
		await screen.findByTestId("workspace-tools-tree");

		await typeInSearch("release");

		expect(screen.queryByText("Release note")).toBeNull();
		expect(screen.queryByText("Company style")).toBeNull();
		expect(screen.getByTestId("agent-skills-empty-state").textContent).toBe("No results found");
	});

	test("opens a workspace skill in the shared materials catalog", async () => {
		const server = await openSkillsPanel();
		await switchTo("workspace");

		fireEvent.click(await screen.findByTestId("workspace-tools-node-company-style"));

		await waitFor(() => expect(mockPushPath).toHaveBeenCalledWith("/workspace-tools/skills/company-style"));
		expect(server.to("/api/workspaceTools/getLink").map((request) => request.query)).toEqual([
			{ type: "skill", id: "company-style" },
		]);
	});

	test("says the workspace has no skills yet, and how to add them, when it has none", async () => {
		await openSkillsPanel({ inWorkspace: [] });
		await switchTo("workspace");

		const empty = await screen.findByTestId("agent-skills-empty-state");
		expect(empty.textContent).toContain("The workspace has no skills yet");
		expect(empty.textContent).toContain(
			"Add skills to the shared materials, and they appear in every catalog of the workspace",
		);
	});
});

describe("the skills panel on the home page (workspace-only)", () => {
	test("shows only workspace skills without the scope switcher, create button, or catalog skill requests", async () => {
		const server = await openSkillsPanel({ workspaceOnly: true });

		expect(await screen.findByTestId("workspace-tools-tree")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Company style" })).toBeTruthy();
		expect(screen.getByText("Use it when you write documentation.")).toBeTruthy();
		expect(screen.queryByTestId("panel-scope-catalog")).toBeNull();
		expect(screen.queryByTestId("panel-scope-workspace")).toBeNull();
		expect(screen.queryByTestId("create-agent-skill")).toBeNull();
		expect(screen.queryByText("Release note")).toBeNull();
		expect(server.to("/api/article/provider/getItemList")).toEqual([]);
	});

	test("opens a workspace skill in the shared materials catalog", async () => {
		const server = await openSkillsPanel({ workspaceOnly: true });

		fireEvent.click(await screen.findByTestId("workspace-tools-node-company-style"));

		await waitFor(() => expect(mockPushPath).toHaveBeenCalledWith("/workspace-tools/skills/company-style"));
		expect(server.to("/api/workspaceTools/getLink").map((request) => request.query)).toEqual([
			{ type: "skill", id: "company-style" },
		]);
	});
});

describe("the skills panel in a workspace without shared materials", () => {
	test("has no scope switcher, and keeps the create button and the catalog skills", async () => {
		const server = await openSkillsPanel({ state: disabledTools() });

		expect(screen.queryByTestId("panel-scope-catalog")).toBeNull();
		expect(screen.queryByTestId("panel-scope-workspace")).toBeNull();
		expect(screen.queryByText("Workspace")).toBeNull();
		expect(screen.getByTestId("create-agent-skill")).toBeTruthy();
		expect(screen.getAllByTestId("agent-skill-row")).toHaveLength(1);
		expect(server.to("/api/workspaceTools/getTree")).toEqual([]);
	});
});
