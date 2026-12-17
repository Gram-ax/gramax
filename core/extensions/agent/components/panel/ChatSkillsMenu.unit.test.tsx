import type { SelectedSkill } from "@ext/agent/components/types/chat";
import type { AgentSkill } from "@ext/agent/core/agentResourcesProvider";
import type { ToolsTreeNode, WorkspaceToolsState } from "@ext/workspaceTools";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { serve } from "../testUtils/fakeServer";
import {
	AppStand,
	disabledTools,
	enabledTools,
	skillNode,
	toolsRoutes,
	toolsStateLoaded,
} from "../testUtils/workspaceToolsStand";
import { ChatSkillsMenu } from "./ChatSkillsMenu";

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { useCheckPermission: () => false },
}));

const catalogSkill = (name: string, content = "Use it when asked."): AgentSkill => ({
	name,
	catalogName: "docs",
	itemPath: `@skills/${name}`,
	description: "",
	content,
});

const catalogSkills = [catalogSkill("Release note"), catalogSkill("Bug analysis")];

const workspaceSkills: ToolsTreeNode[] = [
	skillNode("company-style", "Company style"),
	skillNode("release-note", "Release note"),
	skillNode("releases", "Releases", {
		selectable: false,
		children: [skillNode("changelog", "Changelog")],
	}),
	skillNode("draft", "Draft", { selectable: false }),
];

type Stand = {
	state?: WorkspaceToolsState;
	inWorkspace?: ToolsTreeNode[];
	inCatalog?: AgentSkill[];
	selected?: SelectedSkill | null;
	catalogName?: string | null;
};

const openSkillsMenu = async ({
	state = enabledTools(),
	inWorkspace = workspaceSkills,
	inCatalog = catalogSkills,
	selected = null,
	catalogName = "docs",
}: Stand = {}) => {
	const server = serve(toolsRoutes({ state, skills: inWorkspace }));
	const onSkillChange = jest.fn<void, [SelectedSkill | null]>();

	render(
		<AppStand>
			<DropdownMenu open>
				<DropdownMenuTrigger />
				<DropdownMenuContent>
					<ChatSkillsMenu
						catalogName={catalogName}
						isLoading={false}
						onClose={jest.fn()}
						onSkillChange={onSkillChange}
						onSkillDeleted={jest.fn()}
						selectedSkill={selected}
						skills={inCatalog}
					/>
				</DropdownMenuContent>
			</DropdownMenu>
		</AppStand>,
	);
	await toolsStateLoaded(server);

	const skillsItem = screen.getByText("Skills");
	await act(async () => {
		skillsItem.focus();
		fireEvent.keyDown(skillsItem, { key: "ArrowRight" });
		await new Promise((resolve) => setTimeout(resolve, 0));
	});

	return { onSkillChange, server };
};

const catalogGroup = () => screen.getByTestId("picker-group-catalog");
const workspaceGroup = () => screen.getByTestId("picker-group-workspace");
const titlesIn = (group: HTMLElement) =>
	within(group)
		.getAllByRole("menuitem")
		.map((item) => item.textContent);
const search = (query: string) =>
	act(async () => {
		fireEvent.change(screen.getByPlaceholderText("Search skills..."), { target: { value: query } });
	});

describe("the skills menu of the chat on the home page", () => {
	test("lists only the workspace skills, with no groups and with skills management", async () => {
		await openSkillsMenu({ catalogName: null });
		await screen.findByRole("menuitem", { name: "Company style" });

		expect(screen.queryByTestId("picker-group-catalog")).toBeNull();
		expect(screen.queryByTestId("picker-group-workspace")).toBeNull();
		expect(screen.queryByRole("menuitem", { name: "Bug analysis" })).toBeNull();
		expect(screen.getByRole("menuitem", { name: "Manage skills" })).toBeTruthy();
		expect(screen.getAllByRole("menuitem", { name: "Release note" })).toHaveLength(1);
	});

	test("attaches a workspace skill with its title and the id of its article", async () => {
		const { onSkillChange } = await openSkillsMenu({ catalogName: null });

		fireEvent.click(await screen.findByRole("menuitem", { name: "Company style" }));

		expect(onSkillChange.mock.calls).toStrictEqual([[{ name: "Company style", workspaceId: "company-style" }]]);
	});
});

describe("the skills menu of the chat in a workspace with shared materials", () => {
	test("lists the skills of the catalog and of the workspace as two labelled groups", async () => {
		const { server } = await openSkillsMenu();

		expect(within(catalogGroup()).getByText("Catalog")).toBeTruthy();
		expect(titlesIn(catalogGroup())).toEqual(["Release note", "Bug analysis"]);
		expect(within(workspaceGroup()).getByText("Workspace")).toBeTruthy();
		expect(await within(workspaceGroup()).findByText("Company style")).toBeTruthy();
		expect(server.to("/api/workspaceTools/getTree").map((request) => request.query)).toEqual([{ type: "skill" }]);
		expect(server.unrouted).toEqual([]);
	});

	test("lists a catalog skill and a workspace skill of one title, each in its group", async () => {
		await openSkillsMenu();
		await within(workspaceGroup()).findByText("Release note");

		expect(screen.getAllByRole("menuitem", { name: "Release note" })).toHaveLength(2);
		expect(within(catalogGroup()).getByRole("menuitem", { name: "Release note" })).toBeTruthy();
		expect(within(workspaceGroup()).getByRole("menuitem", { name: "Release note" })).toBeTruthy();
	});

	test("attaches a workspace skill with its title and the id of its article", async () => {
		const { onSkillChange } = await openSkillsMenu();

		fireEvent.click(await within(workspaceGroup()).findByRole("menuitem", { name: "Company style" }));

		expect(onSkillChange.mock.calls).toStrictEqual([[{ name: "Company style", workspaceId: "company-style" }]]);
	});

	test("attaches a catalog skill by its name alone", async () => {
		const { onSkillChange } = await openSkillsMenu();

		fireEvent.click(within(catalogGroup()).getByRole("menuitem", { name: "Release note" }));

		expect(onSkillChange.mock.calls).toStrictEqual([[{ name: "Release note" }]]);
	});

	test("detaches the attached workspace skill when it is chosen again", async () => {
		const { onSkillChange } = await openSkillsMenu({
			selected: { name: "Company style", workspaceId: "company-style" },
		});

		fireEvent.click(await within(workspaceGroup()).findByRole("menuitem", { name: "Company style" }));

		expect(onSkillChange.mock.calls).toStrictEqual([[null]]);
	});

	test("detaches the attached catalog skill when it is chosen again", async () => {
		const { onSkillChange } = await openSkillsMenu({ selected: { name: "Release note" } });

		fireEvent.click(within(catalogGroup()).getByRole("menuitem", { name: "Release note" }));

		expect(onSkillChange.mock.calls).toStrictEqual([[null]]);
	});

	test("swaps the attached skill for its namesake from the other group instead of detaching it", async () => {
		const { onSkillChange } = await openSkillsMenu({ selected: { name: "Release note" } });

		fireEvent.click(await within(workspaceGroup()).findByRole("menuitem", { name: "Release note" }));

		expect(onSkillChange.mock.calls).toStrictEqual([[{ name: "Release note", workspaceId: "release-note" }]]);
	});

	test("shows an empty workspace skill, says why it cannot be attached, and does not attach it", async () => {
		const { onSkillChange } = await openSkillsMenu();

		const empty = await within(workspaceGroup()).findByRole("menuitem", {
			name: "Draft",
			description: "An empty skill cannot be attached",
		});
		expect(empty.getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(empty);
		fireEvent.keyDown(empty, { key: "Enter" });

		expect(onSkillChange).not.toHaveBeenCalled();
	});

	test("keeps a section of workspace skills closed until it is clicked, and that click attaches nothing", async () => {
		const { onSkillChange } = await openSkillsMenu();
		const section = () => within(workspaceGroup()).getByRole("menuitem", { name: "Releases" });
		await within(workspaceGroup()).findByText("Releases");
		expect(section().getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByRole("menuitem", { name: "Changelog" })).toBeNull();

		fireEvent.click(section());
		expect(section().getAttribute("aria-expanded")).toBe("true");
		expect(within(workspaceGroup()).getByRole("menuitem", { name: "Changelog" })).toBeTruthy();

		fireEvent.click(section());
		expect(screen.queryByRole("menuitem", { name: "Changelog" })).toBeNull();
		expect(onSkillChange).not.toHaveBeenCalled();
	});

	test("attaches a workspace skill that lies in a section, by the id of its own article", async () => {
		const { onSkillChange } = await openSkillsMenu({
			inWorkspace: [
				skillNode("guides", "Guides", {
					selectable: false,
					children: [skillNode("how-to", "How-to")],
				}),
			],
		});

		fireEvent.click(await within(workspaceGroup()).findByRole("menuitem", { name: "Guides" }));
		fireEvent.click(within(workspaceGroup()).getByRole("menuitem", { name: "How-to" }));

		expect(onSkillChange.mock.calls).toStrictEqual([[{ name: "How-to", workspaceId: "how-to" }]]);
	});

	test("searches both groups with one query", async () => {
		await openSkillsMenu();
		await within(workspaceGroup()).findByText("Company style");

		await search("release");

		expect(titlesIn(catalogGroup())).toEqual(["Release note"]);
		expect(within(workspaceGroup()).queryByText("Company style")).toBeNull();
		expect(within(workspaceGroup()).getByRole("menuitem", { name: "Release note" })).toBeTruthy();
	});

	test("says once that nothing is found when the search misses in both groups, without group labels", async () => {
		await openSkillsMenu();
		await within(workspaceGroup()).findByText("Company style");

		await search("zzzz");

		expect(screen.getAllByText("No results found")).toHaveLength(1);
		expect(screen.queryByTestId("picker-group-catalog")).toBeNull();
		expect(screen.queryByTestId("picker-group-workspace")).toBeNull();
	});

	test("is one row saying there are no skills, without group labels, when both groups are empty", async () => {
		await openSkillsMenu({ inCatalog: [], inWorkspace: [] });

		expect(await screen.findByRole("menuitem", { name: "No skills" })).toBeTruthy();
		expect(screen.queryByTestId("picker-group-catalog")).toBeNull();
		expect(screen.queryByTestId("picker-group-workspace")).toBeNull();
	});

	test("keeps the catalog skills usable while the shared materials failed to load, and offers to reload them", async () => {
		const failed = enabledTools({
			status: "error",
			onDisk: false,
			error: { kind: "clone", message: "503", seq: 1 },
		});
		const { onSkillChange } = await openSkillsMenu({ state: failed });

		expect(workspaceGroup().textContent).toContain("Failed to load shared materials");
		expect(screen.getByRole("menuitem", { name: "Reload" })).toBeTruthy();
		fireEvent.click(within(catalogGroup()).getByRole("menuitem", { name: "Release note" }));
		expect(onSkillChange.mock.calls).toStrictEqual([[{ name: "Release note" }]]);
	});
});

describe("the skills menu of the chat in a workspace without shared materials", () => {
	test("is the one list of catalog skills it was, with no groups and no request for workspace skills", async () => {
		const { onSkillChange, server } = await openSkillsMenu({ state: disabledTools() });

		expect(screen.queryByTestId("picker-group-catalog")).toBeNull();
		expect(screen.queryByTestId("picker-group-workspace")).toBeNull();
		expect(screen.queryByTestId("picker-list")).toBeNull();
		expect(screen.queryByText("Catalog")).toBeNull();
		expect(screen.queryByText("Workspace")).toBeNull();
		expect(screen.queryByText("Company style")).toBeNull();
		expect(server.to("/api/workspaceTools/getTree")).toEqual([]);

		fireEvent.click(screen.getByRole("menuitem", { name: "Release note" }));
		expect(onSkillChange.mock.calls).toStrictEqual([[{ name: "Release note" }]]);
	});
});
