import type { CommandTree } from "@app/commands";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import { parsePathCandidates } from "@ext/enterprise/pathname/parsePathCandidates";
import { findLinkedCatalog } from "@ext/enterprise/pathname/resolvePageDataByPathname";
import { addEvent, Level, span } from "@ext/loggers/opentelemetry";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import type { PluginProps } from "@gramax/sdk";
import { clearAllPlugins, getPluginIsReady, loadPlugins, makePluginReady } from "@plugins/store";
import type { PluginLoadIssue, PluginLoadResult } from "@plugins/store/PluginStore";
import type { PluginConfig } from "@plugins/types";
import { ensureWorkspacePluginsLoaded } from "./WorkspacePluginBootstrap";

export interface RouteWorkspacePluginPreload<TArgs> {
	getRoute: (args: TArgs) => string | undefined;
	getProps?: (args: TArgs) => PluginProps | undefined;
	onPluginLoadError?: (pluginName: string) => void;
	onPluginCompatibilityIssue?: (issue: PluginLoadIssue) => void;
	onError?: (error: unknown) => void;
}

export const defaultOnPluginLoadError = (pluginName: string) =>
	addEvent("plugin-load-error", Level.Commands, { name: pluginName });
export const defaultOnError = (error: unknown) => span()?.recordException(error as Error);

interface LoadRouteWorkspacePluginsOptions {
	route: string;
	app: Application;
	commands: CommandTree;
	props?: PluginProps;
	force?: boolean;
	// Override store ops to use server-side ALS state instead of the Zustand default.
	clearAllPlugins?: () => void;
	loadPlugins?: (plugins: PluginConfig[], props?: PluginProps, app?: unknown) => Promise<PluginLoadResult>;
	makePluginReady?: () => void;
	getPluginIsReady?: () => boolean;
	onPluginLoadError?: (pluginName: string) => void;
	onPluginCompatibilityIssue?: (issue: PluginLoadIssue) => void;
	onError?: (error: unknown) => void;
}

export const resolveRouteWorkspacePath = async (route: string, app: Application): Promise<WorkspacePath> => {
	const { catalogName } = RouterPathProvider.parsePath(route);
	const isEditorLink = parsePathCandidates(route).some(({ group, repo }) => group && repo);

	// Same workspace choice as page resolution: a same-named catalog from another source must not move the workspace.
	if (isEditorLink) await findLinkedCatalog(route, app.wm);
	else if (catalogName) await app.wm.getCatalogOrFindAtAnyWorkspace(catalogName);
	else if (app.wm.hasWorkspace() || getExecutingEnvironment() !== "tauri") await app.wm.currentOrDefault();

	return app.wm.maybeCurrent()?.path();
};

export const loadRouteWorkspacePlugins = async ({
	route,
	app,
	commands,
	props,
	force,
	clearAllPlugins: ClearAllPlugins = clearAllPlugins,
	loadPlugins: LoadPlugins = loadPlugins,
	makePluginReady: MakePluginReady = makePluginReady,
	getPluginIsReady: GetPluginIsReady = getPluginIsReady,
	onPluginLoadError,
	onPluginCompatibilityIssue,
	onError,
}: LoadRouteWorkspacePluginsOptions) => {
	const workspacePath = await resolveRouteWorkspacePath(route, app);

	return ensureWorkspacePluginsLoaded({
		workspacePath,
		props: props ?? { gesUrl: app.em.getConfig().gesUrl },
		app,
		force,
		getPlugins: (path) => commands.workspace.assets.plugins.getPlugins.do({ workspacePath: path }),
		clearAllPlugins: ClearAllPlugins,
		loadPlugins: LoadPlugins,
		makePluginReady: MakePluginReady,
		getPluginIsReady: GetPluginIsReady,
		onPluginLoadError,
		onPluginCompatibilityIssue,
		onError,
	});
};
