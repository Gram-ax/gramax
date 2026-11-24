import { env } from "@utils/utils";
import { withToolsRepoLock } from "./toolsRepoLock";

/**
 * The workspace tools repository of the local GES stand, driven straight through the GitLab API.
 *
 * This is how a spec plays "someone else": seeding the fragments every spec reads, and publishing a
 * new version of a tool while the app under test is not looking. The token is the stand's own
 * `GIT_SERVER_TOKEN` — the account GES itself pushes with — so nothing here needs a second login.
 */

const BRANCH = "master";

/** `<group>/<repo>` the stand's GES hands out; its last segment is the tools catalog name. */
export const toolsRepoPath = (): string =>
	env.optional("WORKSPACE_TOOLS_PROJECT_PATH") || "gramax-test/workspace-tools";

export const toolsCatalogName = (): string => toolsRepoPath().split("/").pop()!;

/** Text, or `{ base64 }` for a binary; `null` deletes the path. */
export type ToolsFileContent = string | { base64: string };
export type ToolsFiles = Record<string, ToolsFileContent | null>;

const apiBase = () => `${env("GIT_SERVER_URL")}/api/v4/projects/${encodeURIComponent(toolsRepoPath())}`;

const request = async (path: string, init?: RequestInit): Promise<Response> =>
	fetch(`${apiBase()}${path}`, {
		...init,
		headers: {
			"PRIVATE-TOKEN": env("GIT_SERVER_TOKEN"),
			...(init?.body ? { "Content-Type": "application/json" } : {}),
		},
	});

const toBase64 = (content: ToolsFileContent) =>
	typeof content === "string" ? Buffer.from(content, "utf-8").toString("base64") : content.base64;

/** The file as `master` has it, base64; `null` when the path or the branch is missing. */
const readBase64 = async (filePath: string): Promise<string | null> => {
	const res = await request(`/repository/files/${encodeURIComponent(filePath)}?ref=${BRANCH}`);
	if (res.status === 404) return null;
	if (!res.ok) throw new Error(`GitLab read ${filePath}: ${res.status} ${await res.text()}`);
	return ((await res.json()) as { content: string }).content;
};

export const readToolsFile = async (filePath: string): Promise<string | null> => {
	const base64 = await readBase64(filePath);
	return base64 === null ? null : Buffer.from(base64, "base64").toString("utf-8");
};

/** Every file path on `master`; empty for a repository without commits. */
export const listToolsFiles = async (): Promise<string[]> => {
	const paths: string[] = [];
	for (let page = 1; ; page++) {
		const res = await request(`/repository/tree?recursive=true&per_page=100&page=${page}&ref=${BRANCH}`);
		if (res.status === 404) return paths;
		if (!res.ok) throw new Error(`GitLab tree: ${res.status} ${await res.text()}`);
		const entries = (await res.json()) as { type: string; path: string }[];
		if (!entries.length) return paths;
		paths.push(...entries.filter((entry) => entry.type === "blob").map((entry) => entry.path));
	}
};

type Action = { action: "create" | "update" | "delete"; file_path: string; content?: string; encoding?: "base64" };

const diff = async (files: ToolsFiles): Promise<Action[]> => {
	const actions: Action[] = [];
	for (const [filePath, content] of Object.entries(files)) {
		const current = await readBase64(filePath);
		if (content === null) {
			if (current !== null) actions.push({ action: "delete", file_path: filePath });
			continue;
		}
		const wanted = toBase64(content);
		if (current === wanted) continue;
		actions.push({
			action: current === null ? "create" : "update",
			file_path: filePath,
			content: wanted,
			encoding: "base64",
		});
	}
	return actions;
};

/**
 * Brings the listed paths on `master` to the given state in one commit, and leaves every other path alone — specs
 * running side by side each own their own paths.
 *
 * Nothing is committed when the paths already match, so a seed that runs before every spec does not move
 * `origin/master` and does not make the app fetch anything. Commits from all workers take turns.
 */
export const writeToolsFiles = async (files: ToolsFiles, message: string): Promise<boolean> =>
	withToolsRepoLock(async () => {
		const actions = await diff(files);
		if (!actions.length) return false;

		const res = await request("/repository/commits", {
			method: "POST",
			body: JSON.stringify({ branch: BRANCH, commit_message: message, actions }),
		});
		if (!res.ok) throw new Error(`GitLab commit: ${res.status} ${await res.text()}`);
		return true;
	});

/** `master` head, or `null` for a repository without commits. */
export const toolsHead = async (): Promise<string | null> => {
	const res = await request(`/repository/branches/${BRANCH}`);
	if (res.status === 404) return null;
	if (!res.ok) throw new Error(`GitLab branch: ${res.status} ${await res.text()}`);
	return ((await res.json()) as { commit: { id: string } }).commit.id;
};
