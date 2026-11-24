import { expect, type Page, test } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { recentSpans } from "@utils/spans";

/**
 * How long a write may take to reach the index — or a replay to reach the working copy.
 *
 * Generous on purpose: this is not a budget anybody is measuring, it is the point past which the
 * write has to be called lost rather than late.
 */
export const INDEX_CATCHUP = 15_000;

/** Mirrors `RepositoryState` — only the parts a test asserts on. */
export type RepoStateSnapshot = {
	value: "default" | "checkout" | "syncing" | "stashConflict" | "mergeConflict";
	stashHash?: string;
	commitHeadBefore?: string;
	conflictPaths?: string[];
};

export type SyncCountSnapshot = { pull: number; push: number; hasChanges: boolean };

/**
 * What the repository thinks it is in the middle of.
 *
 * Read off `.git/gramax/state.json` rather than the in-memory provider: the file is what survives a
 * reload, and the reload path is the one that decides whether a stash comes back.
 */
export const readRepoState = async (page: Page, catalogName: string): Promise<RepoStateSnapshot> => {
	return await evaluateOnApp(
		page,
		async (catalogName: string) => {
			const { wm } = await window.app!;
			const fp = wm.current().getFileProvider();
			const path = window.debug.intoPath(`${catalogName}/.git/gramax/state.json`);

			if (!(await fp.exists(path))) return { value: "default" as const };

			const state = JSON.parse(await fp.read(path));
			return {
				commitHeadBefore: state.data?.commitHeadBefore,
				// `GitMergeResult` carries the conflicting path under `ours`; that is the name the
				// resolve command wants back.
				conflictPaths: (state.data?.conflictFiles ?? []).map(
					(file: { ours?: { path?: string }; path?: string }) => file.ours?.path ?? file.path,
				),
				stashHash: state.data?.stashHash,
				value: state.value,
			};
		},
		catalogName,
	);
};

/**
 * Paths the index holds against HEAD.
 *
 * This is the input `Repository.stash()` decides on: on web it never calls `gvc.add()`, so an empty
 * index here means no stash is taken at all, however dirty the working copy looks.
 */
export const readIndexChanges = async (page: Page, catalogName: string): Promise<string[]> => {
	return await evaluateOnApp(
		page,
		async (catalogName: string) => {
			const { wm } = await window.app!;
			const catalog = await wm.current().getContextlessCatalog(catalogName);
			const changes = await catalog.repo.gvc.getChanges("index");
			return changes.map((change) => change.path.value);
		},
		catalogName,
	);
};

/**
 * What the app tells the reader about a path — the answer the left navigation and the publish panel
 * read. Not git's own index: that keeps the path unmerged until the operation is published.
 */
export const readArticleStatus = async (page: Page, catalogName: string, repoPath: string): Promise<string | null> => {
	return await evaluateOnApp(
		page,
		async ({ catalogName, repoPath }: { catalogName: string; repoPath: string }) => {
			const app = await window.app!;
			const ctx = await app.contextFactory.fromWeb({ language: "ru" });
			const commands = await window.debug.commands();
			const statuses = await commands.versionControl.statuses.do({ catalogName, ctx });
			// The command answers in workspace paths, the caller asks in repository ones: the catalog
			// the status belongs to is already known, so its name comes off before they are compared.
			const normalize = (path: string) => path.replace(/^\/+/, "").replace(`${catalogName}/`, "");
			const found = statuses.find((status) => normalize(status.path) === normalize(repoPath));
			return found ? String(found.status) : null;
		},
		{ catalogName, repoPath },
	);
};

/** Stash oids Gramax has created for this catalog, newest first — the `WebStashCache` log. */
export const listStashOids = async (page: Page, catalogName: string): Promise<string[]> => {
	return await evaluateOnApp(
		page,
		async (catalogName: string) => {
			const { wm } = await window.app!;
			const repoPath = (await wm.current().getContextlessCatalog(catalogName)).repo.gvc.getPath().value;
			// The cache is keyed by repository path, which is the catalog directory, not its name.
			const stashes = window.debug.gitStashes(repoPath);
			return (Array.isArray(stashes) ? stashes : []).map((item) => item.oid);
		},
		catalogName,
	);
};

/**
 * Stash oids the repository actually holds, newest first.
 *
 * Read out of the `refs/stash` reflog, because that reflog *is* the stash list — `stash_save`
 * appends to it and `stash_drop` rewrites it. Read here rather than through the `stash_list`
 * command on purpose: that command is what the recovery under test uses, and a test that asks the
 * same code the same question cannot catch it being wrong.
 *
 * Reflog lines are `<old-oid> <new-oid> <author> <time>\t<message>`; the new oid is the stash.
 */
export const listRepoStashes = async (page: Page, catalogName: string): Promise<string[]> => {
	return await evaluateOnApp(
		page,
		async (catalogName: string) => {
			const { wm } = await window.app!;
			const fp = wm.current().getFileProvider();
			const path = window.debug.intoPath(`${catalogName}/.git/logs/refs/stash`);

			if (!(await fp.exists(path))) return [];

			return (await fp.read(path))
				.split("\n")
				.filter(Boolean)
				.map((line) => line.split(" ")[1]!)
				.reverse();
		},
		catalogName,
	);
};

export const readSyncCount = async (page: Page, catalogName: string): Promise<SyncCountSnapshot> => {
	return await evaluateOnApp(
		page,
		async (catalogName: string) => {
			const { wm } = await window.app!;
			const catalog = await wm.current().getContextlessCatalog(catalogName);
			const count = await catalog.repo.storage.getSyncCount();
			return { hasChanges: Boolean(count.hasChanges), pull: count.pull, push: count.push };
		},
		catalogName,
	);
};

export const fileExists = async (page: Page, path: string): Promise<boolean> => {
	return await evaluateOnApp(
		page,
		async (path: string) => {
			const { wm } = await window.app!;
			return await wm.current().getFileProvider().exists(window.debug.intoPath(path));
		},
		path,
	);
};

export const readWorkdirFile = async (page: Page, path: string): Promise<string> => {
	return await evaluateOnApp(
		page,
		async (path: string) => {
			const { wm } = await window.app!;
			return await wm.current().getFileProvider().read(window.debug.intoPath(path));
		},
		path,
	);
};

/**
 * Waits until the index holds the paths just written behind the app's back.
 *
 * `Repository.stash()` decides on the index, not on the working copy — `readIndexChanges` above says
 * so, and `WorkdirRepository` says why: "the file provider's events are fired and not awaited, so a
 * write reaches the index some time after it reaches the disk … or it decides there is nothing to
 * put aside while the edit is still on its way".
 *
 * So a case that writes and checks out straight after can hand the checkout a working copy it
 * believes is clean. Nothing errors: no stash is taken, and the edit is gone. The failure then
 * surfaces several steps later as content that does not match, which names neither the write nor
 * the moment it was lost.
 *
 * Called at the site rather than folded into the writers: a file git was told to ignore never
 * reaches the index and never can be seen there (`status` runs with `include_ignored(false)`), so
 * a writer that waited unconditionally would hang on exactly the cases that are about being
 * ignored. Pass the paths the case then expects the checkout to carry.
 */
export const waitForIndexed = async (page: Page, ...workdirPaths: string[]): Promise<void> => {
	const [catalogName] = workdirPaths[0]!.split("/");
	// The index is keyed inside the repository, the helpers take workspace paths: the catalog name
	// is the first segment of one and absent from the other.
	const expected = workdirPaths.map((path) => path.split("/").slice(1).join("/"));

	try {
		await expect
			.poll(async () => (await readIndexChanges(page, catalogName!)).map((path) => path.replace(/^\/+/, "")), {
				message: `write never reached the index: ${expected.join(", ")}`,
				timeout: INDEX_CATCHUP,
			})
			.toEqual(expect.arrayContaining(expected));
	} catch (error) {
		// The trace shows the write and the empty polls, not what the app did in between. The spans
		// name the git calls that ran around the write and which of them failed. A page that died
		// cannot answer for them; the failure that brought us here still has to be the one reported.
		try {
			await test.info().attach("git-spans-around-the-write", {
				body: JSON.stringify(await recentSpans(page, 80), null, 2),
				contentType: "application/json",
			});
		} catch (spansError) {
			console.warn(`could not attach spans: ${String(spansError)}`);
		}
		throw error;
	}
};

/**
 * Opens the catalog's repository in the app without navigating to the catalog.
 *
 * Only an open repository stages what is written: its file-provider subscription is what puts an edit
 * into the index, and an edit written before it exists never gets there.
 */
export const openRepository = async (page: Page, catalogName: string): Promise<void> => {
	await evaluateOnApp(
		page,
		async (catalogName: string) => {
			const { wm } = await window.app!;
			await wm.current().getContextlessCatalog(catalogName);
		},
		catalogName,
	);
};

/** Writes a file straight to the working copy, the way a user's editor would. */
export const writeWorkdirFile = async (page: Page, path: string, content: string): Promise<void> => {
	await evaluateOnApp(
		page,
		async ({ path, content }: { path: string; content: string }) => {
			const { wm } = await window.app!;
			const encoder = new TextEncoder();
			await wm
				.current()
				.getFileProvider()
				.write(window.debug.intoPath(path), encoder.encode(content) as unknown as Buffer);
		},
		{ content, path },
	);
};

/**
 * Writes raw bytes, for the cases about binary resources.
 *
 * Playwright serialises the argument, and a `Uint8Array` does not survive that intact — a plain
 * number array does, and is rebuilt on the other side.
 */
export const writeWorkdirBytes = async (page: Page, path: string, bytes: number[]): Promise<void> => {
	await evaluateOnApp(
		page,
		async ({ path, bytes }: { path: string; bytes: number[] }) => {
			const { wm } = await window.app!;
			await wm
				.current()
				.getFileProvider()
				.write(window.debug.intoPath(path), new Uint8Array(bytes) as unknown as Buffer);
		},
		{ bytes, path },
	);
};

export const readWorkdirBytes = async (page: Page, path: string): Promise<number[]> => {
	return await evaluateOnApp(
		page,
		async (path: string) => {
			const { wm } = await window.app!;
			const content = await wm.current().getFileProvider().readAsBinary(window.debug.intoPath(path));
			return Array.from(new Uint8Array(content));
		},
		path,
	);
};

export const deleteWorkdirFile = async (page: Page, path: string): Promise<void> => {
	await evaluateOnApp(
		page,
		async (path: string) => {
			const { wm } = await window.app!;
			await wm.current().getFileProvider().delete(window.debug.intoPath(path));
		},
		path,
	);
};

/** A rename, as git sees it: the delete and the add both reach the index through the move event. */
export const moveWorkdirFile = async (page: Page, from: string, to: string): Promise<void> => {
	await evaluateOnApp(
		page,
		async ({ from, to }: { from: string; to: string }) => {
			const { wm } = await window.app!;
			await wm.current().getFileProvider().move(window.debug.intoPath(from), window.debug.intoPath(to));
		},
		{ from, to },
	);
};

/**
 * Resolves a conflict through the command rather than the resolver dialog.
 *
 * The dialog resolves hunk by hunk inside a code editor, and driving that widget would test the
 * editor, not the stash. What these cases are about lives behind it: whether resolving drops the
 * stash and clears the state.
 */
export const resolveConflict = async (
	page: Page,
	catalogName: string,
	files: { path: string; content: string }[],
): Promise<void> => {
	await evaluateOnApp(
		page,
		async ({ catalogName, files }: { catalogName: string; files: { path: string; content: string }[] }) => {
			const app = await window.app!;
			const ctx = await app.contextFactory.fromWeb({ language: "ru" });
			const commands = await window.debug.commands();
			await commands.versionControl.mergeConflict.resolve.do({ catalogName, ctx, files });
		},
		{ catalogName, files },
	);
};

/**
 * Throws away everything uncommitted, so the next case starts from the branch as published.
 *
 * Cheaper than publishing between cases — a serial block shares one repository, and eight pushes
 * to a real GitLab cost more than the cases themselves.
 */
export const discardAllChanges = async (page: Page, catalogName: string): Promise<void> => {
	await evaluateOnApp(
		page,
		async (catalogName: string) => {
			const { wm } = await window.app!;
			const { gvc } = (await wm.current().getContextlessCatalog(catalogName)).repo;

			const changes = await gvc.getChanges("index");
			const paths = changes.map((change) => change.path);
			if (!paths.length) return;

			await gvc.restore(true, paths);
			await gvc.restore(false, paths);
		},
		catalogName,
	);
};

/** The commit a local branch points at, read straight off its ref file. */
export const readBranchHead = async (page: Page, catalogName: string, branch: string): Promise<string | null> => {
	return await evaluateOnApp(
		page,
		async ({ branch, catalogName }: { branch: string; catalogName: string }) => {
			const { wm } = await window.app!;
			const fp = wm.current().getFileProvider();
			const path = window.debug.intoPath(`${catalogName}/.git/refs/heads/${branch}`);

			if (!(await fp.exists(path))) return null;
			return (await fp.read(path)).trim();
		},
		{ branch, catalogName },
	);
};

/** The commit `HEAD` points at right now, read through the repository the app itself holds. */
export const readHeadCommit = async (page: Page, catalogName: string): Promise<string> => {
	return await evaluateOnApp(
		page,
		async (catalogName: string) => {
			const { wm } = await window.app!;
			const { gvc } = (await wm.current().getContextlessCatalog(catalogName)).repo;
			return (await gvc.getCommitHash()).toString();
		},
		catalogName,
	);
};

/**
 * Points a standing stash conflict at another commit to abort back to. Through the state provider, not
 * `state.json`: the provider caches what it read, so a file edit would never reach the abort.
 */
export const setCommitHeadBefore = async (page: Page, catalogName: string, commitHeadBefore: string): Promise<void> => {
	await evaluateOnApp(
		page,
		async ({ catalogName, commitHeadBefore }: { catalogName: string; commitHeadBefore: string }) => {
			const { wm } = await window.app!;
			const state = await (await wm.current().getContextlessCatalog(catalogName)).repo.getState();
			const inner = state.inner;
			if (inner.value !== "stashConflict") throw new Error(`expected a stashConflict, got ${inner.value}`);
			await state.saveState({ ...inner, data: { ...inner.data, commitHeadBefore } });
		},
		{ catalogName, commitHeadBefore },
	);
};
