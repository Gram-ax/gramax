import type GitStorage from "@ext/git/core/GitStorage/GitStorage";

export type ToolsRepository = { path: string; group: string; name: string };

const SEGMENT = /^[\w.-]+$/;

/** A repository outside any group is none: its bare name would be a workspace folder, displaced by the tools. */
export const parseToolsRepository = (value: unknown): ToolsRepository | null => {
	if (typeof value !== "string") return null;

	const segments = value
		.trim()
		.replace(/^\/+|\/+$/g, "")
		.replace(/\.git$/, "")
		.split("/");
	if (segments.length < 2) return null;
	if (segments.some((segment) => !SEGMENT.test(segment) || segment === "." || segment === "..")) return null;

	const name = segments.pop();
	return { path: [...segments, name].join("/"), group: segments.join("/"), name };
};

export const originPathOf = async (storage: GitStorage): Promise<string> =>
	[await storage.getGroup(), await storage.getName()].filter(Boolean).join("/");

export const isSameToolsRepository = (a: ToolsRepository | null, b: ToolsRepository | null): boolean =>
	a?.path.toLowerCase() === b?.path.toLowerCase();
