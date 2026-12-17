import type { PageProps } from "@components/Pages/models/Pages";
import type PageDataContext from "@core/Context/PageDataContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { SourceDataContext } from "@core-ui/ContextServices/SourceDataService";
import GlobalSyncCountService, { type CatalogSyncValues } from "@core-ui/ContextServices/SyncCount/GlobalSyncCount";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { initRefresh } from "@core-ui/utils/initGlobalFuncs";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type { Decorator } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { useApi } from "./harness";

const WORKSPACE_PATH = "/Users/demo/gramax";

/** The storage the fixtures' catalogs were cloned from: connected, so a failed clone can be retried. */
export const HOME_SOURCE: GitSourceData = {
	sourceType: SourceType.gitLab,
	domain: "gitlab.example.com",
	token: "",
	userName: "Анна Смирнова",
	userEmail: "anna@example.com",
};

export const catalogLink = (name: string, patch: Partial<CatalogLink> = {}): CatalogLink => ({
	name,
	title: name,
	description: "",
	logo: "",
	style: null,
	group: "",
	order: 0,
	status: "ready",
	pathname: `/${HOME_SOURCE.domain}/docs/${name}/master/-/`,
	cloneArgs: { url: `https://${HOME_SOURCE.domain}/docs/${name}.git`, sourceName: HOME_SOURCE.domain },
	...patch,
});

const pageData = {
	isLogged: true,
	workspace: {
		current: WORKSPACE_PATH,
		defaultPath: `${WORKSPACE_PATH}/.workspace`,
		workspaces: [{ name: "Документация", path: WORKSPACE_PATH }],
	},
	conf: { version: "6.3.1", isRelease: true, basePath: "", isReadOnly: false, enterprise: {}, enterpriseCloud: {} },
} as PageDataContext;

/** No permissions come with the page: outside GES the editor lets its user do everything. */
const PAGE_PROPS = { context: pageData } as PageProps;

const SOURCES = [HOME_SOURCE];

const apiUrlCreator = new ApiUrlCreator("");

const syncCountsKey = `sync-counts:${WORKSPACE_PATH}`;

/** The home page the cards stand on: workspace, storage, permissions, sync counts; a retried clone starts at once. */
export const withHomePage =
	(syncCounts: CatalogSyncValues = {}): Decorator =>
	(Story) => {
		// The counts paint from this cache before the first answer, as on a launch of the app.
		localStorage.setItem(syncCountsKey, JSON.stringify(syncCounts));
		useApi({
			"storage/getAllSyncCount": () => syncCounts,
			"storage/startClone": () => ({ alreadyExist: false }),
		});
		// A story must not reload its own frame.
		initRefresh(() => {}, null);

		return (
			<HomeStand>
				<Story />
			</HomeStand>
		);
	};

const HomeStand = ({ children }: { children: ReactNode }) => (
	<PageDataContextService.Provider value={pageData}>
		<ApiUrlCreatorStoreProvider value={apiUrlCreator}>
			<PermissionService.Init pageProps={PAGE_PROPS}>
				<WorkspaceService.Init pageProps={PAGE_PROPS}>
					<SourceDataContext.Provider value={SOURCES}>
						<GlobalSyncCountService.Provider>
							<>{children}</>
						</GlobalSyncCountService.Provider>
					</SourceDataContext.Provider>
				</WorkspaceService.Init>
			</PermissionService.Init>
		</ApiUrlCreatorStoreProvider>
	</PageDataContextService.Provider>
);
