import { AGENT_CHAT_PANEL_ID, setAgentChatIsOpen } from "@ext/agent/components/store/AgentChatIsOpenStore";
import type { SelectedSkill } from "@ext/agent/components/types/chat";
import { AGENT_SKILLS_PANEL_ID } from "@ext/agent/components/types/constants";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import { ChatToolsMenu } from "./ChatToolsMenu";

const mockRefetchSkills = jest.fn();
const mockFetch = jest.fn();
let mockSkills: Array<{ id?: string; name?: string; description: string; content?: string }>;

jest.mock("@core-ui/hooks/useApi", () => ({
	RequestStatus: { Init: "init", Loading: "loading", Success: "success" },
	useApi: () => ({
		call: mockRefetchSkills,
		data: mockSkills,
		status: "success",
	}),
}));

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: ESM interop flag
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { removeFileInGramaxDir: (id: string) => `remove/${id}` };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

jest.mock("@ext/agent/components/utils/openAgentSecretsSettings", () => ({
	useOpenAgentSecretsSettings: () => () => {},
}));

describe("ChatToolsMenu", () => {
	beforeEach(() => {
		mockSkills = [
			{ name: "Review PR", description: "Review a pull request" },
			{ name: "Bug analysis", description: "Analyze a bug" },
		];
		useFloatingPanelStore.setState({ detachedPanels: {}, panels: {}, slots: {} });
		useFloatingPanelStore.getState().registerPanel({ id: AGENT_CHAT_PANEL_ID, title: "Agent" });
		setAgentChatIsOpen(true);
	});

	it("renders an unnamed skill without crashing the search filter", () => {
		mockSkills = [{ name: undefined, description: "Not named yet" }];

		render(
			createElement(
				TooltipProvider,
				null,
				createElement(ChatToolsMenu, {
					catalogName: "docs",
					onFileChange: jest.fn(),
					onSkillChange: jest.fn(),
					selectedSkill: null,
				}),
			),
		);

		fireEvent.keyDown(screen.getByRole("button", { name: "Add file and more" }), { key: "Enter" });
		const skillsTrigger = screen.getByText("Skills");
		skillsTrigger.focus();
		fireEvent.keyDown(skillsTrigger, { key: "ArrowRight" });

		expect(screen.getByText("Unnamed skill")).not.toBeNull();
	});

	it("opens skills in a searchable submenu", () => {
		render(
			createElement(
				TooltipProvider,
				null,
				createElement(ChatToolsMenu, {
					catalogName: "docs",
					onFileChange: jest.fn(),
					onSkillChange: jest.fn(),
					selectedSkill: null,
				}),
			),
		);

		fireEvent.keyDown(screen.getByRole("button", { name: "Add file and more" }), { key: "Enter" });
		const skillsTrigger = screen.getByText("Skills");
		skillsTrigger.focus();
		fireEvent.keyDown(skillsTrigger, { key: "ArrowRight" });

		const search = screen.getByPlaceholderText("Search skills...");
		expect(search.getAttribute("type")).toBe("search");

		fireEvent.change(search, { target: { value: "bug" } });

		expect(screen.queryByText("Review PR")).toBeNull();
		expect(screen.getByText("Bug analysis")).not.toBeNull();
	});

	it("opens the skills panel next to the agent panel", () => {
		useFloatingPanelStore.getState().registerPanel({ id: AGENT_SKILLS_PANEL_ID, title: "Skills" });
		const agentPanel = document.createElement("div");
		agentPanel.dataset.floatingPanelId = AGENT_CHAT_PANEL_ID;
		agentPanel.getBoundingClientRect = () =>
			({ bottom: 680, height: 480, left: 600, right: 920, top: 200, width: 320 }) as DOMRect;
		document.body.append(agentPanel);

		render(
			createElement(
				TooltipProvider,
				null,
				createElement(ChatToolsMenu, {
					catalogName: "docs",
					onFileChange: jest.fn(),
					onSkillChange: jest.fn(),
					selectedSkill: null,
				}),
			),
		);

		fireEvent.keyDown(screen.getByRole("button", { name: "Add file and more" }), { key: "Enter" });
		const skillsTrigger = screen.getByText("Skills");
		skillsTrigger.focus();
		fireEvent.keyDown(skillsTrigger, { key: "ArrowRight" });
		fireEvent.click(screen.getByText("Manage skills"));

		expect(useFloatingPanelStore.getState().panels[AGENT_SKILLS_PANEL_ID].position).toEqual({ x: 268, y: 200 });
		agentPanel.remove();
	});

	describe("in a workspace without shared materials", () => {
		const openSkills = (selectedSkill: SelectedSkill | null) => {
			mockSkills = [
				{ name: "Review PR", description: "Review a pull request", content: "Read the diff first." },
				{ name: "Bug analysis", description: "Analyze a bug", content: "Reproduce it first." },
			];
			const onSkillChange = jest.fn<void, [SelectedSkill | null]>();
			const fetchMock = jest.fn();
			global.fetch = fetchMock as unknown as typeof fetch;

			render(
				createElement(
					TooltipProvider,
					null,
					createElement(ChatToolsMenu, {
						catalogName: "docs",
						onFileChange: jest.fn(),
						onSkillChange,
						selectedSkill,
					}),
				),
			);
			fireEvent.keyDown(screen.getByRole("button", { name: "Add file and more" }), { key: "Enter" });
			const skillsTrigger = screen.getByText("Skills");
			skillsTrigger.focus();
			fireEvent.keyDown(skillsTrigger, { key: "ArrowRight" });

			const submenu = screen.getByPlaceholderText("Search skills...").closest<HTMLElement>("[role='menu']");
			if (!submenu) throw new Error("the skills submenu did not open");
			return { onSkillChange, fetchMock, submenu };
		};

		it("lists the catalog skills as the one list it was: no groups, no labels, nothing asked of the server", () => {
			const { submenu, fetchMock } = openSkills(null);

			expect(
				within(submenu)
					.getAllByRole("menuitem")
					.map((item) => item.textContent),
			).toEqual(["Review PR", "Bug analysis", "Manage skills"]);
			expect(screen.queryByTestId("picker-group-catalog")).toBeNull();
			expect(screen.queryByTestId("picker-group-workspace")).toBeNull();
			expect(screen.queryByTestId("picker-list")).toBeNull();
			expect(screen.queryByText("Catalog")).toBeNull();
			expect(screen.queryByText("Workspace")).toBeNull();
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("attaches a skill by its name alone", () => {
			const { onSkillChange } = openSkills(null);

			fireEvent.click(screen.getByRole("menuitem", { name: "Review PR" }));

			expect(onSkillChange.mock.calls).toStrictEqual([[{ name: "Review PR" }]]);
		});

		it("detaches the attached skill when it is chosen again", () => {
			const { onSkillChange } = openSkills({ name: "Review PR" });

			fireEvent.click(screen.getByRole("menuitem", { name: "Review PR" }));

			expect(onSkillChange.mock.calls).toStrictEqual([[null]]);
		});

		it("swaps the attached skill for another one that is chosen", () => {
			const { onSkillChange } = openSkills({ name: "Review PR" });

			fireEvent.click(screen.getByRole("menuitem", { name: "Bug analysis" }));

			expect(onSkillChange.mock.calls).toStrictEqual([[{ name: "Bug analysis" }]]);
		});
	});

	it("clears the selected skill and refetches the list after deleting it", async () => {
		mockSkills = [{ id: "review-pr", name: "Review PR", description: "Review a pull request", content: "Review" }];
		mockFetch.mockResolvedValue({ ok: true });
		jest.spyOn(window, "confirm").mockResolvedValue(true);
		const onSkillChange = jest.fn();

		render(
			createElement(
				TooltipProvider,
				null,
				createElement(ChatToolsMenu, {
					catalogName: "docs",
					onFileChange: jest.fn(),
					onSkillChange,
					selectedSkill: { name: "Review PR" },
				}),
			),
		);

		fireEvent.keyDown(screen.getByRole("button", { name: "Add file and more" }), { key: "Enter" });
		const skillsTrigger = screen.getByText("Skills");
		skillsTrigger.focus();
		fireEvent.keyDown(skillsTrigger, { key: "ArrowRight" });
		fireEvent.click(screen.getByRole("button", { name: "Actions" }));
		fireEvent.click(screen.getByText("Delete"));

		await waitFor(() => expect(mockRefetchSkills).toHaveBeenCalled());
		expect(mockFetch).toHaveBeenCalledWith("remove/review-pr");
		expect(onSkillChange).toHaveBeenCalledWith(null);
	});
});
