import AgentSkillService from "@ext/agent/components/skills/AgentSkillService";
import { setChatState } from "@ext/agent/components/store/ChatStore";
import type { SelectedSkill } from "@ext/agent/components/types/chat";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AttachFiles } from "../hooks/useAttachFiles";
import { serve } from "../testUtils/fakeServer";
import { AppStand, enabledTools, toolsRoutes, toolsStateLoaded } from "../testUtils/workspaceToolsStand";
import { ChatFooter } from "./ChatFooter";

const mockPushPath = jest.fn();

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { useCheckPermission: () => false },
}));

const NO_ATTACH: AttachFiles = {
	attachFiles: () => Promise.resolve([]),
	detachFile: () => {},
	dropAttachment: () => {},
	restoreAttachment: () => {},
	deleteAttachmentFile: () => {},
	isAttaching: () => false,
	fileError: null,
	setFileError: () => {},
};

const CATALOG_SKILLS = "/api/article/provider/getItemList";
const TOOL_LINK = "/api/workspaceTools/getLink";

const catalogArticle = { id: "release-note-catalog", title: "Release note" };

/** Both scopes hold a skill titled «Release note»: only the scope of the attached one tells which article opens. */
const showChatWith = async (selectedSkill: SelectedSkill) => {
	const server = serve({
		...toolsRoutes({
			state: enabledTools(),
			skills: [],
			links: { "release-note": "/workspace-tools/skills/release-note" },
		}),
		[CATALOG_SKILLS]: () => [catalogArticle],
	});
	const openCatalogSkill = jest.spyOn(AgentSkillService, "openItem").mockImplementation(() => undefined);
	act(() => setChatState({ activeSessionId: "session-1", selectedSkill }));

	render(
		<AppStand>
			<ChatFooter attach={NO_ATTACH} />
		</AppStand>,
	);
	await toolsStateLoaded(server);

	return { server, openCatalogSkill };
};

const clickSkillTag = () =>
	act(async () => {
		fireEvent.click(screen.getByText("Release note"));
		await new Promise((resolve) => setTimeout(resolve, 0));
	});

beforeEach(() => mockPushPath.mockClear());
afterEach(() => jest.restoreAllMocks());

describe("a click on the tag of the attached skill", () => {
	test("opens a workspace skill in the shared materials catalog, not the catalog skill of the same name", async () => {
		const { server, openCatalogSkill } = await showChatWith({ name: "Release note", workspaceId: "release-note" });

		await clickSkillTag();

		await waitFor(() => expect(mockPushPath).toHaveBeenCalledWith("/workspace-tools/skills/release-note"));
		expect(server.to(TOOL_LINK).map((request) => request.query)).toEqual([{ type: "skill", id: "release-note" }]);
		expect(server.to(CATALOG_SKILLS)).toEqual([]);
		expect(openCatalogSkill).not.toHaveBeenCalled();
	});

	test("opens a catalog skill in its catalog, as before, and asks nothing of the shared materials", async () => {
		const { server, openCatalogSkill } = await showChatWith({ name: "Release note" });

		await clickSkillTag();

		await waitFor(() => expect(openCatalogSkill).toHaveBeenCalledWith(catalogArticle));
		expect(server.to(CATALOG_SKILLS).map((request) => request.query)).toEqual([
			{ type: "agentSkill", catalogName: "docs" },
		]);
		expect(server.to(TOOL_LINK)).toEqual([]);
		expect(mockPushPath).not.toHaveBeenCalled();
	});
});
