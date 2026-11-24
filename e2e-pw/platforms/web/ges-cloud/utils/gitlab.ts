import type { Page } from "@playwright/test";
import { env } from "@utils/utils";

type TreeEntry = { path: string; type: "blob" | "tree" };

/** Deletes only a disposable publication project, keeping the prepared workspace and tools project. */
export const deletePublishedRepository = async (page: Page, projectPath: string): Promise<void> => {
	if (!projectPath.split("/").at(-1)?.startsWith("e2e-catalog-"))
		throw new Error(`Not a disposable publication project: ${projectPath}`);
	const status = await page.evaluate(async (resourceId) => {
		const response = await fetch("/enterprise-cloud/organization/repositories/delete", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ resourceIds: [resourceId] }),
		});
		return response.status;
	}, projectPath);
	if (status !== 200) throw new Error(`GES repository cleanup failed: ${status}`);
	const response = await fetch(
		`${env("GES_CLOUD_GITLAB_SERVER_URL")}/api/v4/projects/${encodeURIComponent(projectPath)}`,
		{
			method: "DELETE",
			headers: { "PRIVATE-TOKEN": env("GES_CLOUD_GITLAB_ADMIN_TOKEN") },
		},
	);
	if (!response.ok && response.status !== 404) throw new Error(`GitLab project cleanup failed: ${response.status}`);
};

const gitlabWrite = async (path: string, body: unknown): Promise<Response> => {
	const res = await fetch(`${env("GES_CLOUD_GITLAB_SERVER_URL")}/api/v4/${path}`, {
		method: "POST",
		headers: { "PRIVATE-TOKEN": env("GES_CLOUD_GITLAB_ADMIN_TOKEN"), "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!res.ok) throw new Error(`GitLab POST /${path} failed: ${res.status} ${await res.text()}`);
	return res;
};

/** Creates a GitLab project holding a catalog titled `title`, with one article, on its `master` branch. */
export const createCatalogRepository = async (projectPath: string, title: string): Promise<void> => {
	const separator = projectPath.lastIndexOf("/");
	const group = await gitlabApi<{ id: number }>(`groups/${encodeURIComponent(projectPath.slice(0, separator))}`);
	const path = projectPath.slice(separator + 1);
	await gitlabWrite("projects", { name: path, path, namespace_id: group.id, default_branch: "master" });
	await gitlabWrite(`projects/${encodeURIComponent(projectPath)}/repository/commits`, {
		branch: "master",
		commit_message: "Prepare the e2e catalog",
		actions: [
			{ action: "create", file_path: ".doc-root.yml", content: `title: ${title}\n` },
			{ action: "create", file_path: "article.md", content: "---\ntitle: Article\n---\n\nPrepared content.\n" },
		],
	});
};

const gitlabGet = async (path: string): Promise<Response> => {
	const res = await fetch(`${env("GES_CLOUD_GITLAB_SERVER_URL")}/api/v4/${path}`, {
		headers: { "PRIVATE-TOKEN": env("GES_CLOUD_GITLAB_ADMIN_TOKEN") },
	});
	if (!res.ok) throw new Error(`GitLab GET /${path} failed: ${res.status} ${await res.text()}`);
	return res;
};

const gitlabApi = async <T>(path: string): Promise<T> => {
	const res = await gitlabGet(path);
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

/** The project's default branch as it is now: its file paths and what each of them holds. */
export const readRepository = async (projectPath: string) => {
	const project = encodeURIComponent(projectPath);
	const { default_branch: branch } = await gitlabApi<{ default_branch: string }>(`projects/${project}`);
	const ref = encodeURIComponent(branch);
	const tree = await gitlabApi<TreeEntry[]>(
		`projects/${project}/repository/tree?recursive=true&per_page=100&ref=${ref}`,
	);
	const rawFile = (path: string) => `projects/${project}/repository/files/${encodeURIComponent(path)}/raw?ref=${ref}`;

	return {
		paths: tree.filter((entry) => entry.type === "blob").map((entry) => entry.path),
		/** The committed text of a file: for a file tracked by LFS, its pointer. */
		readFile: (path: string) => gitlabApi<string>(rawFile(path)),
		/** The bytes the LFS storage holds for the file. */
		readLfsObject: async (path: string) =>
			Buffer.from(await (await gitlabGet(`${rawFile(path)}&lfs=true`)).arrayBuffer()),
	};
};

/** Every Markdown file of the project's default branch, by its path. */
export const readMarkdownFiles = async (projectPath: string): Promise<Record<string, string>> => {
	const { paths, readFile } = await readRepository(projectPath);

	const files: Record<string, string> = {};
	for (const path of paths.filter((path) => path.endsWith(".md"))) files[path] = await readFile(path);
	return files;
};
