import type Context from "@core/Context/Context";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import Permission from "@ext/security/logic/Permission/Permission";
import { configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";
import SecurityRules from "@ext/security/logic/SecurityRules";
import type User from "@ext/security/logic/User/User";
import type { Workspace } from "@ext/workspace/Workspace";
import type { ReloadResult, ToolsTreeNode, ToolsType, WorkspaceToolsState } from "../model/types";
import { cloneTools, ensureTools, probeTools } from "./ensureTools";
import { reloadTools } from "./reloadTools";
import type { ListedTool } from "./ToolsReader";
import ToolsRuntime from "./ToolsRuntime";

const DISABLED: WorkspaceToolsState = { enabled: false };

/** A portal user may be unable to read the tools catalog; before it is on disk, a permission on its name decides. */
export const canReadTools = (workspace: Workspace, user: User): boolean => {
	const runtime = ToolsRuntime.find(workspace);
	const name = runtime?.repository?.name;
	return !!name && SecurityRules.canReadCatalog(user, runtime.entry()?.perms ?? new Permission([]), name);
};

export const getState = async (workspace: Workspace, user: User): Promise<WorkspaceToolsState> => {
	if (!canReadTools(workspace, user)) return DISABLED;
	return (await ToolsRuntime.find(workspace)?.state()) ?? DISABLED;
};

export const ensure = async (
	workspace: Workspace,
	rp: RepositoryProvider,
	ctx: Context,
): Promise<WorkspaceToolsState> => {
	const runtime = ToolsRuntime.find(workspace);
	if (!runtime) return DISABLED;
	await ensureTools(runtime, rp, ctx);
	await runtime.invalidator.settle();
	return canReadTools(workspace, ctx.user) ? await runtime.state() : DISABLED;
};

export const getTree = async (workspace: Workspace, user: User, type: ToolsType): Promise<ToolsTreeNode[]> => {
	if (!canReadTools(workspace, user)) return [];
	return (await ToolsRuntime.find(workspace)?.reader.tree(type)) ?? [];
};

export const listTools = async (workspace: Workspace, user: User, type: ToolsType): Promise<ListedTool[]> => {
	if (!canReadTools(workspace, user)) return [];
	return (await ToolsRuntime.find(workspace)?.reader.list(type)) ?? [];
};

export const getLink = async (
	workspace: Workspace,
	user: User,
	type: ToolsType,
	id: string,
): Promise<{ pathname: string } | null> => {
	if (!canReadTools(workspace, user)) return null;
	return (await ToolsRuntime.find(workspace)?.reader.link(type, id)) ?? null;
};

/** A read-only app, such as a portal, clones the tools with its own token: only a workspace administrator reloads. */
export const canReloadTools = (workspace: Workspace, user: User): boolean =>
	!!ToolsRuntime.find(workspace)?.repository &&
	user.workspacePermission.enough(workspace.path(), configureWorkspacePermission);

export const reload = async (
	workspace: Workspace,
	rp: RepositoryProvider,
	ctx: Context,
	confirmed?: string,
	readOnly = false,
): Promise<ReloadResult> => {
	const runtime = ToolsRuntime.find(workspace);
	if (!runtime) return { kind: "done", state: DISABLED };
	const answer = await reloadTools(runtime, {
		clone: (lease) => cloneTools(runtime, rp, ctx, lease),
		probe: () => probeTools(runtime, rp, ctx),
		confirmed,
		force: readOnly,
	});
	if (answer?.kind === "confirm") return answer;
	const state = await runtime.state();
	return answer ? { kind: "done", state, refusal: answer.refusal } : { kind: "done", state };
};
