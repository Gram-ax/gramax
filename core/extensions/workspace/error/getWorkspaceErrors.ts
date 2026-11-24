import type GetErrorComponent from "@ext/errorHandlers/logic/GetErrorComponent";
import WorkspaceAccessDeniedError from "@ext/workspace/error/components/WorkspaceAccessDeniedError";
import WorkspaceLayoutChangedError from "@ext/workspace/error/components/WorkspaceLayoutChangedError";
import { WORKSPACE_ACCESS_DENIED } from "@ext/workspace/error/WorkspaceAccessDenied";
import { WORKSPACE_LAYOUT_CHANGED } from "@ext/workspace/error/WorkspaceLayoutChanged";
import type { ComponentProps, ReactNode } from "react";

const getWorkspaceErrors = (): { [key: string]: (args: ComponentProps<typeof GetErrorComponent>) => ReactNode } => ({
	[WORKSPACE_ACCESS_DENIED]: WorkspaceAccessDeniedError,
	[WORKSPACE_LAYOUT_CHANGED]: WorkspaceLayoutChangedError,
});

export default getWorkspaceErrors;
