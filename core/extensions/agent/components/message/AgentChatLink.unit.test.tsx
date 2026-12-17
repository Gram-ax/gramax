import * as downloads from "@core-ui/downloadResource";
import AgentSkillService from "@ext/agent/components/skills/AgentSkillService";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import useChatStore from "../store/ChatStore";
import { serve } from "../testUtils/fakeServer";
import { AppStand, enabledTools, skillNode, toolsRoutes, toolsStateLoaded } from "../testUtils/workspaceToolsStand";
import * as attachmentFetch from "../utils/fetchStoredAttachment";
import { AgentChatLink } from "./AgentChatLink";
import { AssistantMarkdown } from "./AssistantMarkdown";

const mockPushPath = jest.fn();
const mockPushQuery = jest.fn();
const mockRouter = { path: "/", query: { mode: "edit" }, pushPath: mockPushPath, pushQuery: mockPushQuery };

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => mockRouter }));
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

beforeEach(() => {
	mockPushPath.mockClear();
	mockPushQuery.mockClear();
});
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

describe("a link the agent gave to a fragment", () => {
	const showFragmentLink = (href: string, path: string) => {
		mockRouter.path = path;
		render(<AgentChatLink href={href}>Release note</AgentChatLink>);
	};

	test("in another catalog, or on the home page, goes to that catalog and asks it to open the fragment", async () => {
		showFragmentLink("/-/-/-/-/docs?openFragment=pvr", "/");

		await clickLink();

		expect(mockPushPath).toHaveBeenCalledWith("/-/-/-/-/docs", { openFragment: "pvr" });
		expect(mockPushQuery).not.toHaveBeenCalled();
	});

	test("in its own catalog opens the fragment over the article being read", async () => {
		showFragmentLink("/-/-/-/-/docs?openFragment=pvr", "/-/-/-/-/docs/guides/setup.md");

		await clickLink();

		expect(mockPushQuery).toHaveBeenCalledWith({ mode: "edit", openFragment: "pvr" });
		expect(mockPushPath).not.toHaveBeenCalled();
	});

	test("leading to another site stays an ordinary link", () => {
		showFragmentLink("https://example.com/?openFragment=pvr", "/");

		expect(screen.getByRole("link").getAttribute("href")).toBe("https://example.com/?openFragment=pvr");
	});

	test("in a catalog whose name starts the same is another catalog", async () => {
		showFragmentLink("/-/-/-/-/docs?openFragment=pvr", "/-/-/-/-/docs-old/intro.md");

		await clickLink();

		expect(mockPushPath).toHaveBeenCalledWith("/-/-/-/-/docs", { openFragment: "pvr" });
	});
});

test("an attachment link in assistant markdown downloads the saved file", async () => {
	const filename = "Отчёт #1 (50%).pdf";
	const storagePath = `sessions/s1/files/id/${filename}`;
	const blob = new Blob(["attachment"]);
	const fetchAttachment = jest.spyOn(attachmentFetch, "fetchStoredAttachment").mockResolvedValue(blob);
	const download = jest.spyOn(downloads, "downloadFile").mockImplementation(() => undefined);
	serve(toolsRoutes({ state: enabledTools(), skills: [] }));
	useChatStore.setState({ activeSessionId: "s1" });
	try {
		render(
			<AppStand>
				<AssistantMarkdown text={`[Файл](<@attachments/${encodeURIComponent(storagePath)}>)`} />
			</AppStand>,
		);
		fireEvent.click(await screen.findByRole("button", { name: "Файл" }));
		await waitFor(() => expect(download).toHaveBeenCalledWith(blob, "application/octet-stream", filename));
		expect(fetchAttachment).toHaveBeenCalledWith(expect.anything(), "s1", {
			originalFilename: filename,
			storagePath,
			mime: "application/octet-stream",
		});
	} finally {
		useChatStore.setState({ activeSessionId: null });
	}
});
