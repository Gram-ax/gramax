import type { OnDidCommandEv } from "@core-ui/ApiServices/FetchService";
import GitIndexService, { INDEX_CHANGING_COMMANDS } from "@core-ui/ContextServices/GitIndexService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useApiEvent } from "@core-ui/hooks/useApi";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { WorkspaceToolsState } from "../../model/types";
import { useWorkspaceToolsActions } from "../store/useWorkspaceToolsActions";
import { useWorkspaceToolsStore } from "../store/useWorkspaceToolsStore";
import { showFailedTools, showLandedTools } from "./showLandedTools";

// Built on first use, not on import: this module is reached inside an import cycle, where
// `GitIndexService` is still half-built and its statics are not there yet.
let stateChangingCommands: ReadonlySet<string> | null = null;

export const stateChanging = (): ReadonlySet<string> => {
	if (stateChangingCommands) return stateChangingCommands;
	// A reload clones the tools catalog again, and the changes it drops leave the Publish count with it.
	GitIndexService.addIndexChangingCommand("workspaceTools/reload");
	stateChangingCommands = new Set([...INDEX_CHANGING_COMMANDS, "storage/getAllSyncCount", "storage/fetch"]);
	return stateChangingCommands;
};

const REFRESH_DEBOUNCE_MS = 600;

const isLoading = (state: WorkspaceToolsState) =>
	state.enabled && !state.noSource && (state.status === "absent" || state.status === "cloning");

const willNotLoad = (state: WorkspaceToolsState) => state.enabled && (state.status === "error" || !!state.noSource);

const isPending = (state: WorkspaceToolsState) => state.enabled && state.status !== "ready";

export const becameReady = (before: WorkspaceToolsState, after: WorkspaceToolsState) =>
	isPending(before) && after.enabled && after.status === "ready";

export const becameFailed = (before: WorkspaceToolsState, after: WorkspaceToolsState) =>
	isLoading(before) && willNotLoad(after);

const useShowWhenReady = () => {
	const apiUrlCreator = useApiUrlCreator();
	const apiUrlCreatorRef = useRef(apiUrlCreator);
	apiUrlCreatorRef.current = apiUrlCreator;

	return useCallback(async (run: () => Promise<WorkspaceToolsState | null>) => {
		const before = useWorkspaceToolsStore.getState().state;
		const after = await run();
		if (after && becameReady(before, after)) await showLandedTools(apiUrlCreatorRef.current);
		else if (after && becameFailed(before, after)) await showFailedTools(apiUrlCreatorRef.current);
		return after;
	}, []);
};

export const useWorkspaceToolsSync = () => {
	const { isWeb, isTauri, isDocportal, isStatic, isStaticCli } = usePlatform();
	const workspace = WorkspaceService.current();
	const isLogged = PageDataContextService.value.isLogged;
	const { refresh, ensure } = useWorkspaceToolsActions();
	const showWhenReady = useShowWhenReady();
	const toolsRepository = workspace?.toolsRepository;
	const canConfigureWorkspace = PermissionService.useCheckPermission(configureWorkspacePermission, workspace?.path);
	const canSync =
		!isStatic &&
		!isStaticCli &&
		(!isDocportal || (isLogged && !!workspace?.path && !!canConfigureWorkspace && !!toolsRepository));
	const clonesOnClient = isWeb || isTauri;
	const refreshTimer = useRef<ReturnType<typeof setTimeout>>(null);

	const workspacePath = canSync ? (workspace?.path ?? null) : null;
	useLayoutEffect(() => useWorkspaceToolsStore.getState().switchWorkspace(workspacePath), [workspacePath]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: synced again only when the workspace, its tools path or the login change
	useEffect(() => {
		if (!canSync) return;
		void (async () => {
			const state = await showWhenReady(refresh);
			if (clonesOnClient && state?.enabled && !state.onDisk) await showWhenReady(() => ensure(true, !isLogged));
		})();
		return () => clearTimeout(refreshTimer.current);
	}, [workspacePath, toolsRepository, isLogged, canSync]);

	useDropErrorsWhileLoggedOut(isLogged);

	const onDidCommand = useCallback(
		({ command }: OnDidCommandEv) => {
			if (!canSync || !stateChanging().has(command) || !useWorkspaceToolsStore.getState().state.enabled) return;
			clearTimeout(refreshTimer.current);
			refreshTimer.current = setTimeout(() => void showWhenReady(refresh), REFRESH_DEBOUNCE_MS);
		},
		[canSync, refresh, showWhenReady],
	);
	useApiEvent("on-did-command", onDidCommand);
};

const useDropErrorsWhileLoggedOut = (isLogged: boolean) => {
	const errorSeq = useWorkspaceToolsStore((store) => (store.state.enabled ? store.state.error?.seq : undefined));
	const dismissError = useWorkspaceToolsStore((store) => store.dismissError);

	useEffect(() => {
		if (!isLogged && errorSeq !== undefined) dismissError(errorSeq);
	}, [isLogged, errorSeq, dismissError]);
};
