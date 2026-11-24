import type { WorkspaceToolsState } from "@gramax/core/extensions/workspaceTools";
import { expect, type Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { CATALOG_OPEN, GIT_CALL, GIT_PUBLISH } from "@utils/budgets";
import type { FileTree } from "@web/utils";
import { withToolsRepoLock } from "./toolsRepoLock";

/**
 * What a spec asks the app directly rather than through the screen: the feature's state, the tools
 * catalog on disk, and the git calls a person makes with a button the spec does not care about.
 *
 * Commands run with a context built the way the web app builds its own, so they carry the signed-in
 * user's GES credentials.
 */

export const TOOLS_FOLDER = ".workspace/tools";

export const toolsState = async (page: Page): Promise<WorkspaceToolsState> =>
	evaluateOnApp(
		page,
		async () => {
			const app = await window.app!;
			const ctx = await app.contextFactory.fromWeb({ language: "en" });
			const commands = await window.debug.commands();
			return await commands.workspaceTools.getState.do({ ctx });
		},
		undefined,
	);

const readLink = async (page: Page, type: "fragment" | "template", id: string) =>
	evaluateOnApp(
		page,
		async ({ type, id }) => {
			const app = await window.app!;
			const ctx = await app.contextFactory.fromWeb({ language: "en" });
			const commands = await window.debug.commands();
			return await commands.workspaceTools.getLink.do({ ctx, type, id });
		},
		{ type, id },
	);

/** Where a tool opens in the tools catalog — the page the panel's "Edit" leads to. */
export const toolLink = async (page: Page, type: "fragment" | "template", id: string): Promise<string> => {
	let link: { pathname: string } | null = null;
	await expect
		.poll(
			async () => {
				link = await readLink(page, type, id);
				return link;
			},
			{ timeout: CATALOG_OPEN, message: `link of ${type} ${id}` },
		)
		.not.toBeNull();
	return asPathname(link!.pathname);
};

/** The feature's links are router paths without the leading slash a URL pathname has. */
export const asPathname = (link: string): string => (link.startsWith("/") ? link : `/${link}`);

type ToolsLinks = { catalog: string; fragments: string; templates: string };

/** The tools catalog's own links: the catalog, and its two groups. */
export const toolsLinks = async (page: Page): Promise<ToolsLinks> => {
	let links: ToolsLinks | null = null;
	await expect
		.poll(
			async () => {
				const state = await toolsState(page);
				links =
					state.enabled && state.links.catalog && state.links.fragments && state.links.templates
						? {
								catalog: asPathname(state.links.catalog),
								fragments: asPathname(state.links.fragments),
								templates: asPathname(state.links.templates),
							}
						: null;
				return links;
			},
			{ timeout: CATALOG_OPEN, message: "links of the tools catalog" },
		)
		.not.toBeNull();
	return links!;
};

/** Waits for the state the feature reports, not for anything on screen; a failure shows the whole last state. */
export const expectToolsState = async (
	page: Page,
	expected: Partial<Extract<WorkspaceToolsState, { enabled: true }>>,
	timeout = GIT_CALL,
) => {
	let last: WorkspaceToolsState | undefined;
	try {
		await expect
			.poll(
				async () => {
					last = await toolsState(page);
					return last;
				},
				{ timeout, message: "workspace tools state" },
			)
			.toMatchObject(expected);
	} catch (e) {
		throw new Error(`${(e as Error).message}\nlast state: ${JSON.stringify(last)}`);
	}
};

/** Fetches the tools catalog now, the way the background fetch would ten minutes later. */
export const fetchTools = async (page: Page, catalogName: string): Promise<void> => {
	await evaluateOnApp(
		page,
		async (catalogName) => {
			const app = await window.app!;
			const ctx = await app.contextFactory.fromWeb({ language: "en" });
			const commands = await window.debug.commands();
			await commands.storage.fetchCmd.do({ ctx, catalogName });
		},
		catalogName,
		{ timeout: GIT_CALL },
	);
};

/**
 * Publishes as a person does when others publish too: sync, then publish. Other workers publish to the same
 * repository, so the two steps hold the repository lock, and no one pushes in between.
 */
export const publishCatalog = async (page: Page, catalogName: string, message: string): Promise<void> =>
	withToolsRepoLock(async () => {
		await syncCatalog(page, catalogName);
		// Once, not retried: a second publish after a failed one would hide what failed.
		await page.evaluate(
			async ({ catalogName, message }) => {
				const app = await window.app!;
				const ctx = await app.contextFactory.fromWeb({ language: "en" });
				const commands = await window.debug.commands();
				await commands.storage.publish.do({ catalogName, ctx, message });
			},
			{ catalogName, message },
		);
	});

/** Pulls what others published, as the sync button does. */
export const syncCatalog = async (page: Page, catalogName: string): Promise<void> => {
	await evaluateOnApp(
		page,
		async (catalogName) => {
			const app = await window.app!;
			const ctx = await app.contextFactory.fromWeb({ language: "en" });
			const commands = await window.debug.commands();
			await commands.storage.sync.do({ ctx, catalogName, articlePath: window.debug.intoPath("") });
		},
		catalogName,
		{ timeout: GIT_PUBLISH },
	);
};

/** Throws away every unpublished change in the catalog — the cleanup after a spec that edits tools. */
export const discardAll = async (page: Page, catalogName: string): Promise<void> => {
	await evaluateOnApp(
		page,
		async (catalogName) => {
			const app = await window.app!;
			const catalog = await app.wm.current().getContextlessCatalog(catalogName);
			if (!catalog?.repo.gvc) return;
			const changes = await catalog.repo.gvc.getChanges();
			if (!changes.length) return;
			const commands = await window.debug.commands();
			await commands.versionControl.discard.do({
				catalogName,
				filePaths: changes.map((change) => change.path.value),
				articlePath: window.debug.intoPath(""),
			});
		},
		catalogName,
		{ timeout: GIT_CALL },
	);
};

export const toolsOnDisk = async (page: Page): Promise<boolean> =>
	evaluateOnApp(
		page,
		async (folder) => {
			const { wm } = await window.app!;
			return await wm
				.current()
				.getFileProvider()
				.exists(window.debug.intoPath(`${folder}/.git`));
		},
		TOOLS_FOLDER,
	);

/**
 * Deletes the tools catalog from disk with the app closed, as between two sessions: the page moves to
 * a static file of the same origin, where no app holds the files, and removes the folder from the
 * browser's file system. Deleting under a running app would race its own git calls on that folder.
 * Returns the address to open the app at again.
 */
export const removeToolsWhileClosed = async (page: Page): Promise<string> => {
	const returnTo = page.url();
	const workspaceDir = await evaluateOnApp(
		page,
		async () => {
			const { wm } = await window.app!;
			return wm.current().path().split("/").pop()!;
		},
		undefined,
	);
	await page.goto(new URL("/env.js", returnTo).href);
	await page.evaluate(
		async ({ workspaceDir, folder }) => {
			let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(workspaceDir);
			const parts = folder.split("/");
			for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
			await dir.removeEntry(parts.at(-1)!, { recursive: true });
		},
		{ workspaceDir, folder: TOOLS_FOLDER },
	);
	return returnTo;
};

export const readWorkspaceFile = async (page: Page, path: string): Promise<string | null> =>
	evaluateOnApp(
		page,
		async (path) => {
			const { wm } = await window.app!;
			const fp = wm.current().getFileProvider();
			const target = window.debug.intoPath(path);
			return (await fp.exists(target)) ? await fp.read(target) : null;
		},
		path,
	);

/** The path GES handed out, as the workspace config on disk has it. */
export const configuredToolsRepository = async (page: Page): Promise<string | null> =>
	evaluateOnApp(
		page,
		async () => {
			const { wm } = await window.app!;
			return wm.current().yaml().inner().toolsRepository ?? null;
		},
		undefined,
	);

/**
 * Rewrites the path in the workspace config on disk, and marks the config as just refreshed so the
 * next page load does not ask GES and put the real path back.
 */
export const setConfiguredToolsRepository = async (page: Page, repository: string | null): Promise<void> => {
	await evaluateOnApp(
		page,
		async (repository) => {
			const { wm } = await window.app!;
			const yaml = wm.current().yaml();
			if (repository === null) yaml.delete("toolsRepository");
			else yaml.set("toolsRepository", repository);
			yaml.set("enterprise", { ...yaml.inner().enterprise, lastUpdateDate: Date.now() });
			await yaml.save();
		},
		repository,
	);
};

/** Asks GES for the workspace config now — the path a person without re-login gets it by. */
export const refreshWorkspaceConfig = async (page: Page): Promise<void> => {
	await evaluateOnApp(
		page,
		async () => {
			const commands = await window.debug.commands();
			await commands.enterprise.refreshWorkspace.do();
		},
		undefined,
		{ timeout: GIT_CALL },
	);
};

/** An ordinary catalog next to the GES ones, written straight to disk; the page reloads to scan it. */
export const writeLocalCatalog = async (page: Page, name: string, tree: FileTree): Promise<void> => {
	await evaluateOnApp(
		page,
		async ({ name, tree }) => {
			const { wm } = await window.app!;
			const fp = wm.current().getFileProvider();
			const write = async (node: FileTree | string, path: string): Promise<void> => {
				if (typeof node === "string") {
					await fp.write(window.debug.intoPath(path), node);
					return;
				}
				await fp.mkdir(window.debug.intoPath(path)).catch(() => {});
				for (const [key, value] of Object.entries(node))
					await write(value as FileTree | string, `${path}/${key}`);
			};
			const root = window.debug.intoPath(name);
			if (await fp.exists(root)) await fp.delete(root);
			await write(tree, name);
		},
		{ name, tree },
	);
};
