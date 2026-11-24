import { expect, type Page } from "@playwright/test";

export type CatalogRole = "catalogOwner" | "editor" | "reader";
export type CatalogUserAccess = { email: string; role: CatalogRole };

/** Replaces the users who have access to the catalog, as the Catalogs tab saves them; answers the HTTP status. */
export const saveCatalogAccess = (page: Page, repository: string, users: CatalogUserAccess[]): Promise<number> =>
	page.evaluate(
		async ({ repository, users }) => {
			const response = await fetch("/enterprise-cloud/organization/repositories/save", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					resource: {
						id: repository,
						mainBranch: "",
						mainBranchProtected: false,
						access: { users: users.map(({ email, role }) => ({ value: email, role })), groups: [] },
					},
				}),
			});
			return response.status;
		},
		{ repository, users },
	);

/** Repositories of the catalogs GES lists to the user signed in on `page`. */
export const availableCatalogs = (page: Page): Promise<string[]> =>
	page.evaluate(async () => {
		const response = await fetch("/enterprise-cloud/catalog/available");
		if (!response.ok) throw new Error(`catalog/available: ${response.status}`);
		const { catalogs } = (await response.json()) as { catalogs: { repo: string }[] };
		return catalogs.map(({ repo }) => repo);
	});

const CATALOG_LISTS = ["/enterprise-cloud/catalog/available", "/enterprise-cloud/sso/get-user-settings"];

/** Repositories GES lets the app of the user signed in on `page` clone. */
const settingsRepositories = (page: Page): Promise<string[]> =>
	page.evaluate(async (path) => {
		const response = await fetch(path);
		if (!response.ok) throw new Error(`get-user-settings: ${response.status}`);
		return ((await response.json()) as { workspace: { git: { source: { repos: string[] } } } }).workspace.git.source
			.repos;
	}, CATALOG_LISTS[1]);

/**
 * Checks the catalogs GES shows the user signed in on `page`. The repositories of the user's settings, which Cloud
 * leaves empty today, must never name a hidden catalog either.
 */
export const expectCatalogVisibility = async (
	page: Page,
	{ visible = [], hidden = [] }: { visible?: string[]; hidden?: string[] },
): Promise<void> => {
	const available = await availableCatalogs(page);
	const settings = await settingsRepositories(page);
	for (const repository of visible) expect(available, `catalog/available lists ${repository}`).toContain(repository);
	for (const repository of hidden) {
		expect(available, `catalog/available hides ${repository}`).not.toContain(repository);
		expect(settings, `get-user-settings hides ${repository}`).not.toContain(repository);
	}
};

/** Statuses GES answers the user signed in on `page` when the app asks for its catalogs. */
export const catalogListStatuses = (page: Page): Promise<number[]> =>
	page.evaluate((paths) => Promise.all(paths.map(async (path) => (await fetch(path)).status)), CATALOG_LISTS);

type RepositorySettings = {
	editors: { editors: string[] };
	resources: { id: string; access: { users: { value: string; role: CatalogRole }[] } }[];
};

/** What the Catalogs tab loads, read by the owner or an admin signed in on `page`. */
const repositorySettings = (page: Page): Promise<RepositorySettings> =>
	page.evaluate(async () => {
		const response = await fetch("/enterprise-cloud/organization/repositories/get");
		if (!response.ok) throw new Error(`repositories/get: ${response.status}`);
		return response.json();
	});

/** Users the organization settings list with access to the catalog, with their roles. */
export const catalogAccessOf = async (page: Page, repository: string): Promise<CatalogUserAccess[]> => {
	const resource = (await repositorySettings(page)).resources.find(({ id }) => id === repository);
	expect(resource, `${repository} is among the organization's repositories`).toBeDefined();
	return resource.access.users
		.map(({ value, role }) => ({ email: value, role }))
		.sort((a, b) => a.email.localeCompare(b.email));
};

/** Repositories the organization settings list. */
export const organizationRepositories = async (page: Page): Promise<string[]> =>
	(await repositorySettings(page)).resources.map(({ id }) => id);

/** Members holding the workspace's editor role, as the organization settings list them. */
export const workspaceEditors = async (page: Page): Promise<string[]> =>
	(await repositorySettings(page)).editors.editors;

/** Deletes the catalog from the organization's settings as the user signed in on `page`; answers the HTTP status. */
export const deleteCatalog = (page: Page, repository: string): Promise<number> =>
	page.evaluate(async (repository) => {
		const response = await fetch("/enterprise-cloud/organization/repositories/delete", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ resourceIds: [repository] }),
		});
		return response.status;
	}, repository);
