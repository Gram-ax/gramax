import type { PageProps } from "@components/Pages/models/Pages";
import type PageDataContext from "@core/Context/PageDataContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { AGENT_CHAT_PANEL_ID, setAgentChatIsOpen } from "@ext/agent/components/store/AgentChatIsOpenStore";
import type { AgentSkill } from "@ext/agent/core/agentResourcesProvider";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import type { ToolsTreeNode, WorkspaceToolsState } from "@ext/workspaceTools";
import { WorkspaceToolsRoot } from "@ext/workspaceTools/components";
import type { Decorator } from "@storybook/react-vite";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import type { ReactNode } from "react";
import { type ApiRoutes, useApi } from "./harness";

export const CHAT_CATALOG = "docs";

const catalogSkill = (name: string, description: string): AgentSkill => ({
	name,
	catalogName: CHAT_CATALOG,
	itemPath: `@skills/${name}`,
	description,
	content: `${description}\n\nИнструкция скилла.`,
});

export const CATALOG_SKILLS: AgentSkill[] = [
	catalogSkill("Заметка о релизе", "Используй для заметок о релизе продукта."),
	catalogSkill("Глоссарий продукта", "Используй, когда встречаешь термины продукта."),
];

const node = (id: string, title: string, patch: Partial<ToolsTreeNode> = {}): ToolsTreeNode => ({
	id,
	title,
	description: "",
	selectable: true,
	children: [],
	...patch,
});

/** The Skills group of the shared materials: a skill, a section with skills, and an article left empty. */
export const WORKSPACE_SKILLS: ToolsTreeNode[] = [
	node("style", "Стиль компании", {
		description: "Используй, когда пишешь или правишь текст документации. Обращайся к читателю на «вы».",
	}),
	node("releases", "Релизы", {
		selectable: false,
		children: [
			node("release-note", "Заметка о релизе", { description: "Используй, когда просят заметку о релизе." }),
			node("changelog", "Список изменений", { description: "Используй для списка изменений версии." }),
		],
	}),
	node("draft", "Черновик", { selectable: false }),
];

type EnabledTools = Extract<WorkspaceToolsState, { enabled: true }>;

export const toolsReady = (patch: Partial<EnabledTools> = {}): WorkspaceToolsState => ({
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
	...patch,
});

/** An ordinary workspace: no shared materials, so the chat shows what it showed before them. */
export const TOOLS_OFF: WorkspaceToolsState = { enabled: false };

export type ChatServer = {
	tools: WorkspaceToolsState;
	workspaceSkills?: ToolsTreeNode[];
	catalogSkills?: AgentSkill[];
};

const chatRoutes = ({ tools, workspaceSkills = [], catalogSkills = [] }: ChatServer): ApiRoutes => ({
	"workspaceTools/getState": () => tools,
	"workspaceTools/ensure": () => tools,
	"workspaceTools/getTree": (query) => (query.get("type") === "skill" ? workspaceSkills : []),
	"workspaceTools/getLink": (query) => ({ pathname: `/workspace-tools/skills/${query.get("id")}` }),
	"agent/skills/list": () => ({ skills: catalogSkills }),
});

/** The «+» menu closes itself whenever the chat panel is not open, and only a registered panel opens. */
const openChatPanel = () => {
	const panels = useFloatingPanelStore.getState();
	if (!panels.panels[AGENT_CHAT_PANEL_ID]) panels.registerPanel({ id: AGENT_CHAT_PANEL_ID, title: "AI" });
	setAgentChatIsOpen(true);
};

/** The chat of one catalog in a workspace whose server answers as given. */
export const withChatServer =
	(server: ChatServer): Decorator =>
	(Story) => {
		useApi(chatRoutes(server));
		openChatPanel();

		return (
			<ChatStand>
				<Story />
			</ChatStand>
		);
	};

const apiUrlCreator = new ApiUrlCreator("", CHAT_CATALOG);

const pageData = {
	isLogged: true,
	conf: { version: "6.3.1", isRelease: true, basePath: "", isReadOnly: false, enterprise: {}, enterpriseCloud: {} },
} as PageDataContext;

/** No permissions come with the page: outside GES the editor lets its user do everything. */
const PAGE_PROPS = { context: pageData } as PageProps;

/** The page around the chat: its contexts, and the shared materials mounted the way the app mounts them. */
const ChatStand = ({ children }: { children: ReactNode }) => (
	<PageDataContextService.Provider value={pageData}>
		<ApiUrlCreatorStoreProvider value={apiUrlCreator}>
			<PermissionService.Init pageProps={PAGE_PROPS}>
				<>
					<WorkspaceToolsRoot />
					{children}
				</>
			</PermissionService.Init>
		</ApiUrlCreatorStoreProvider>
	</PageDataContextService.Provider>
);
