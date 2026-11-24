import AgentSkillService from "@ext/agent/components/skills/AgentSkillService";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { serve } from "../testUtils/fakeServer";
import { AppStand, enabledTools, skillNode, toolsRoutes, toolsStateLoaded } from "../testUtils/workspaceToolsStand";
import { AgentChatLink } from "./AgentChatLink";

const mockPushPath = jest.fn();

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { useCheckPermission: () => false },
}));

const CATALOG_SKILLS = "/api/article/provider/getItemList";
const TOOL_LINK = "/api/workspaceTools/getLink";

const catalogArticle = { id: "release-note-catalog", title: "Release note" };

/** Both scopes hold a skill titled «Release note»: only the address in the link tells which one opens. */
const WORKSPACE_SKILLS = [
	skillNode("style", "Style"),
	skillNode("releases", "Releases", { selectable: false, children: [skillNode("release-note", "Release note")] }),
];

const showLink = async (href: string) => {
	const server = serve({
		...toolsRoutes({
			state: enabledTools(),
			skills: WORKSPACE_SKILLS,
			links: {
				"release-note": "/workspace-tools/skills/releases/release-note",
				"no-such-skill": "/workspace-tools/skills",
			},
		}),
		[CATALOG_SKILLS]: () => [catalogArticle],
	});
	const openCatalogSkill = jest.spyOn(AgentSkillService, "openItem").mockImplementation(() => undefined);

	render(
		<AppStand>
			<AgentChatLink href={href}>Release note</AgentChatLink>
		</AppStand>,
	);
	await toolsStateLoaded(server);

	return { server, openCatalogSkill };
};

const clickLink = () =>
	act(async () => {
		fireEvent.click(screen.getByText("Release note"));
		await new Promise((resolve) => setTimeout(resolve, 0));
	});

beforeEach(() => mockPushPath.mockClear());
afterEach(() => jest.restoreAllMocks());

describe("a link the agent gave to a skill", () => {
	test("at the workspace address opens that skill in the shared materials catalog, found by its title", async () => {
		const { server, openCatalogSkill } = await showLink("@workspace/@skills/Release note");

		await clickLink();

		await waitFor(() => expect(mockPushPath).toHaveBeenCalledWith("/workspace-tools/skills/releases/release-note"));
		expect(server.to(TOOL_LINK).map((request) => request.query)).toEqual([{ type: "skill", id: "release-note" }]);
		expect(server.to(CATALOG_SKILLS)).toEqual([]);
		expect(openCatalogSkill).not.toHaveBeenCalled();
	});

	test("at the workspace address, to a skill the tree no longer holds, opens the Skills group", async () => {
		const { server } = await showLink("@workspace/@skills/no-such-skill");

		await clickLink();

		await waitFor(() => expect(mockPushPath).toHaveBeenCalledWith("/workspace-tools/skills"));
		expect(server.to(TOOL_LINK).map((request) => request.query)).toEqual([{ type: "skill", id: "no-such-skill" }]);
	});

	test("in a catalog opens the catalog skill, as before, and asks nothing of the shared materials", async () => {
		const { server, openCatalogSkill } = await showLink("docs/@skills/Release note");

		await clickLink();

		await waitFor(() => expect(openCatalogSkill).toHaveBeenCalledWith(catalogArticle));
		expect(server.to(TOOL_LINK)).toEqual([]);
		expect(server.to("/api/workspaceTools/getTree")).toEqual([]);
		expect(mockPushPath).not.toHaveBeenCalled();
	});
});
