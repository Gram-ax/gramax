import type { MaterialIdentity } from "@ext/serach/Searcher";

export type ToolsType = "fragment" | "template" | "skill";

export type ToolsErrorKind = "clone" | "fetch" | "mismatch" | "empty" | "read" | "reload";

export type ToolsErrorCode = "no-access" | "network";

export type ToolsError = {
	kind: ToolsErrorKind;
	message: string;
	seq: number;
	code?: ToolsErrorCode;
	details?: string;
};

export type ToolsLinks = { catalog: string | null; fragments: string | null; templates: string | null };

export type WorkspaceToolsState =
	| { enabled: false }
	| {
			enabled: true;
			catalogName: string;
			status: "absent" | "cloning" | "ready" | "error";
			onDisk: boolean;
			unpublished: number;
			error?: ToolsError;
			noSource?: true;
			links: ToolsLinks;
	  };

/** On `confirm`, call again with `confirmed` = `unpublished` (`"unknown"` if `null`); `refusal` is caller-only. */
export type ReloadResult =
	| { kind: "confirm"; unpublished: number | null }
	| { kind: "done"; state: WorkspaceToolsState; refusal?: ToolsError };

export type ToolsTreeNode = {
	id: string;
	title: string;
	description: string;
	selectable: boolean;
	material?: MaterialIdentity;
	children: ToolsTreeNode[];
};

export type ToolsReference = { id: string; type: "workspace"; branch: "master" };
