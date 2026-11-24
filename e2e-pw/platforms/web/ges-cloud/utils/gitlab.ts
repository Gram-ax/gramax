import type { Page } from "@playwright/test";
import { env } from "@utils/utils";

type TreeEntry = { path: string; type: "blob" | "tree" };

const gitlabApi = async <T>(path: string): Promise<T> => {
	const res = await fetch(`${env("GES_CLOUD_GITLAB_SERVER_URL")}/api/v4/${path}`, {
		headers: { "PRIVATE-TOKEN": env("GES_CLOUD_GITLAB_ADMIN_TOKEN") },
	});
	if (!res.ok) throw new Error(`GitLab GET /${path} failed: ${res.status} ${await res.text()}`);
	return (res.headers.get("content-type")?.includes("json") ? res.json() : res.text()) as Promise<T>;
};

/**
 * The GitLab group the organization's catalogs are published to (`<root>/<organization>/<workspace>`), as GES tells
 * it to the app. Asked from the page: the browser resolves the organization's host to the local stand, Node would not.
 */
export const getWorkspaceGroup = (page: Page): Promise<string> =>
	page.evaluate(async () => {
		const res = await fetch("/enterprise-cloud/catalog/get-init-data", { method: "POST", credentials: "include" });
		if (!res.ok) throw new Error(`get-init-data: ${res.status}`);
		return ((await res.json()) as { git: { group: string } }).git.group;
	});

/** Every Markdown file of the project's default branch, by its path. */
export const readMarkdownFiles = async (projectPath: string): Promise<Record<string, string>> => {
	const project = encodeURIComponent(projectPath);
	const { default_branch: branch } = await gitlabApi<{ default_branch: string }>(`projects/${project}`);
	const tree = await gitlabApi<TreeEntry[]>(
		`projects/${project}/repository/tree?recursive=true&per_page=100&ref=${encodeURIComponent(branch)}`,
	);

	const files: Record<string, string> = {};
	for (const { path } of tree.filter((entry) => entry.type === "blob" && entry.path.endsWith(".md"))) {
		files[path] = await gitlabApi<string>(
			`projects/${project}/repository/files/${encodeURIComponent(path)}/raw?ref=${encodeURIComponent(branch)}`,
		);
	}
	return files;
};
