import type PageDataContext from "@core/Context/PageDataContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type { ToolsTreeNode, WorkspaceToolsState } from "@ext/workspaceTools";
import { WorkspaceToolsRoot } from "@ext/workspaceTools/components";
import { act, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactElement } from "react";
import type { FakeServer, Route } from "./fakeServer";

type EnabledTools = Extract<WorkspaceToolsState, { enabled: true }>;

export const enabledTools = (patch: Partial<EnabledTools> = {}): EnabledTools => ({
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

export const disabledTools = (): WorkspaceToolsState => ({ enabled: false });

export const skillNode = (id: string, title: string, patch: Partial<ToolsTreeNode> = {}): ToolsTreeNode => ({
	id,
	title,
	description: "",
	selectable: true,
	children: [],
	...patch,
});

type ToolsOnServer = { state: WorkspaceToolsState; skills: ToolsTreeNode[]; links?: Record<string, string> };

/** What the server answers about the workspace tools: the skills group is the only one with anything in it. */
export const toolsRoutes = (tools: ToolsOnServer): Record<string, Route> => ({
	"/api/workspaceTools/getState": () => tools.state,
	"/api/workspaceTools/getTree": ({ query }) => (query.type === "skill" ? tools.skills : []),
	"/api/workspaceTools/getLink": ({ query }) => {
		const pathname = query.type === "skill" ? tools.links?.[query.id] : undefined;
		return pathname ? { pathname } : null;
	},
});

const apiUrlCreator = new ApiUrlCreator("", "docs");

const pageData = {
	isLogged: true,
	conf: { basePath: "", isReadOnly: false, enterprise: {}, enterpriseCloud: {} },
} as PageDataContext;

/** The page around the code under test: its contexts, and the feature mounted the way the app mounts it. */
export const AppStand = ({ children }: { children: ReactElement }) => (
	<PageDataContextService.Provider value={pageData}>
		<ApiUrlCreatorStoreProvider value={apiUrlCreator}>
			<TooltipProvider>
				<>
					<WorkspaceToolsRoot />
					{children}
				</>
			</TooltipProvider>
		</ApiUrlCreatorStoreProvider>
	</PageDataContextService.Provider>
);

/** The feature asks the server for its state on mount; a test goes on once that answer has been applied. */
export const toolsStateLoaded = async (server: FakeServer) => {
	await waitFor(() => expect(server.to("/api/workspaceTools/getState").length).toBeGreaterThan(0));
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
};
