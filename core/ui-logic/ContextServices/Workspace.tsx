import type { PageProps } from "@components/Pages/models/Pages";
import Path from "@core/FileProvider/Path/Path";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type ContextService from "@core-ui/ContextServices/ContextService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import useDeepStable from "@core-ui/hooks/useDeepStable";
import type { ClientWorkspaceConfig, WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { createContext, type ReactElement, useContext } from "react";

const WorkspaceServiceContext = createContext<ClientWorkspaceConfig>(null);

class WorkspaceService implements ContextService {
	Init({ children, pageProps }: { pageProps: PageProps; children: ReactElement }): ReactElement {
		const workspaces = pageProps?.context?.workspace?.workspaces;
		const currentPath = pageProps?.context?.workspace?.current;

		const current = useDeepStable(workspaces.find((w) => w.path === currentPath));

		return <WorkspaceServiceContext.Provider value={current}>{children}</WorkspaceServiceContext.Provider>;
	}

	current() {
		return useContext(WorkspaceServiceContext);
	}

	hasActive() {
		return !!useContext(WorkspaceServiceContext);
	}

	workspaces() {
		return PageDataContextService.value.workspace.workspaces;
	}

	defaultPath() {
		return new Path(PageDataContextService.value.workspace.defaultPath).parentDirectoryPath.value;
	}

	async setActive(workspace: WorkspacePath, apiUrlCreator: ApiUrlCreator, refresh = true) {
		// biome-ignore lint/correctness/noUndeclaredVariables: expected
		if (refresh) clearData();
		await FetchService.fetch(apiUrlCreator.switchWorkspace(workspace));
		if (refresh) await refreshPage();
	}
}

export default new WorkspaceService();
