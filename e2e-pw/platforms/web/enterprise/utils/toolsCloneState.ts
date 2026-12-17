import type { Page } from "@playwright/test";
import { TOOLS_FOLDER } from "./toolsApp";

/**
 * What the tools clone holds that a failure may be about: the lock files git leaves in `.git` when a
 * call dies halfway, and what the app itself still has going. A stale `refs/stash.lock` fails every
 * sync after it, whatever test comes next, so the one that left it is told by the snapshot taken
 * after each test, not by the one that fails.
 */
export interface ToolsCloneState {
	/** `.git` paths ending in `.lock`. */
	locks: string[];
	/** `refs/stash` is there only while something is stashed. */
	stashed: boolean;
	/** Paths the repository sees as changed, or why they could not be read. */
	changes: string[] | string;
	/** The app's own count of what it is busy with. */
	busy: string;
}

type Entries = { entries(): AsyncIterable<[string, FileSystemHandle]> };

const SNAPSHOT_BUDGET = 10_000;

/** Reads the clone through the browser's file system and the app, whichever answers; never throws. */
export const readToolsCloneState = async (page: Page, catalogName: string): Promise<ToolsCloneState | string> => {
	const read = page.evaluate(
		async ({ folder, catalogName }) => {
			const app = await window.app;
			if (!app) return "the app is not up";
			const workspace = app.wm.current();
			const busyState = () => JSON.stringify(window.appBusy?.().counts ?? {});
			const cloning = () => Boolean(window.appBusy?.().counts?.clone);
			if (cloning()) return `Git state skipped during cloning; busy ${busyState()}`;
			const workspaceDir = workspace.path().split("/").pop()!;
			let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(workspaceDir);
			for (const part of folder.split("/")) dir = await dir.getDirectoryHandle(part);
			const git = await dir.getDirectoryHandle(".git");

			const locks: string[] = [];
			let stashed = false;
			const walk = async (handle: FileSystemDirectoryHandle, path: string) => {
				for await (const [name, entry] of (handle as unknown as Entries).entries()) {
					const here = path ? `${path}/${name}` : name;
					if (here === "refs/stash") stashed = true;
					if (name.endsWith(".lock")) locks.push(here);
					if (entry.kind === "directory" && name !== "objects" && name !== "lfs")
						await walk(entry as FileSystemDirectoryHandle, here);
				}
			};
			await walk(git, "");

			// A hung git call would hang this read too: the changes are given a few seconds, not the whole budget.
			const changes = await Promise.race([
				(async () => {
					if (cloning()) return "skipped: clone in progress";
					// Loading an entry here would inspect a partially cloned repository.
					const catalog = workspace.getAllCatalogs().get(catalogName)?.upgrade("catalog");
					if (!catalog?.repo.gvc) return "unreadable: catalog is not loaded";
					const found = await catalog.repo.gvc.getChanges();
					return found.map((change) => change.path.value);
				})().catch((error: Error) => `unreadable: ${error.message}`),
				new Promise<string>((resolve) => setTimeout(() => resolve("unreadable: no answer in 3 s"), 3000)),
			]);

			const busy = busyState();
			return { locks, stashed, changes, busy };
		},
		{ folder: TOOLS_FOLDER, catalogName },
	);

	let timer: ReturnType<typeof setTimeout> | undefined;
	const giveUp = new Promise<string>((resolve) => {
		timer = setTimeout(() => resolve(`unreadable: no answer in ${SNAPSHOT_BUDGET / 1000} s`), SNAPSHOT_BUDGET);
	});
	try {
		return await Promise.race([read, giveUp]);
	} catch (error) {
		return `unreadable: ${(error as Error).message}`;
	} finally {
		clearTimeout(timer);
	}
};

export const describeToolsCloneState = (state: ToolsCloneState | string): string => {
	if (typeof state === "string") return state;
	const changes = typeof state.changes === "string" ? state.changes : `${state.changes.length} changed`;
	return `locks [${state.locks.join(", ") || "none"}], stashed ${state.stashed}, ${changes}, busy ${state.busy}`;
};
