import { type CatalogsDbCall, noneOnFailure } from "@core/CatalogsDb/CatalogsDb";
import { setCatalogChangeSource } from "@core/FileStructue/backend/CatalogTreeSnapshot";

// A worker commits the dirty mark before the write starts. A scan holds a shared lock until
// its snapshot is saved, so no writer can invalidate it halfway through. Closing the tab releases the lock.
const FILES_LOCK = "gramax-web-workspace-files";
const RECOVERY_MARK = "gramax-web-scan-recovery";
// Held by a tab for as long as its git operation runs: a pending operation without it was cut short.
const GIT_OP_LOCK = "gramax-web-git-op:";
let call: CatalogsDbCall | undefined;

export const setWebCatalogsDb = (request: CatalogsDbCall) => {
	call = request;
	if (!navigator.locks) return;
	setCatalogChangeSource({
		journals: isWebWorkspacePath,
		request: (request) => requestData(request).catch(noneOnFailure),
		withoutWriters: (run) => withWebFiles("shared", run),
	});
};

// Every caller has checked that the browser has locks.
const withWebFiles = <T>(mode: LockMode, run: () => Promise<T>): Promise<T> =>
	navigator.locks.request(FILES_LOCK, { mode }, run);

const requestData: CatalogsDbCall = async (request) => {
	if (localStorage.getItem(RECOVERY_MARK)) {
		const invalidated = await call?.({ kind: "dirty", paths: ["/mnt"] }).catch(noneOnFailure);
		if (invalidated !== true) return undefined;
		localStorage.removeItem(RECOVERY_MARK);
	}

	if (request.kind !== "dirty" && request.kind !== "git-start" && request.kind !== "git-end") return call?.(request);

	// Leave a durable fallback before calling a worker that may exit or be serving an in-memory index.
	localStorage.setItem(RECOVERY_MARK, "1");
	const result = await call?.(request).catch(noneOnFailure);
	if (result === true) localStorage.removeItem(RECOVERY_MARK);
	return result;
};

const liveGitOps = async (): Promise<string[]> => {
	const { held = [] } = await navigator.locks.query();
	return held.flatMap(({ name }) => (name?.startsWith(GIT_OP_LOCK) ? [name.slice(GIT_OP_LOCK.length)] : []));
};

export const webCatalogsDb: CatalogsDbCall = async (request) => {
	if (!call || !navigator.locks) return undefined;
	const sent = request.kind === "search-saved" ? { ...request, liveOps: await liveGitOps() } : request;
	return withWebFiles("shared", () => requestData(sent));
};

export const withWebIndex = <T>(run: () => Promise<T>): Promise<T> =>
	call && navigator.locks ? navigator.locks.request("gramax-web-workspace-index", run) : run();

export const isWebWorkspacePath = (path: string) =>
	["/mnt/docs", "/mnt/default"].some((root) => path === root || path.startsWith(`${root}/`));

const fsTargets: Record<string, ("path" | "from" | "to")[]> = {
	write_file: ["path"],
	append_file: ["path"],
	make_dir: ["path"],
	rmfile: ["path"],
	remove_dir: ["path"],
	delete_empty_dirs: ["path"],
	mv: ["from", "to"],
	copy: ["to"],
	hardlink: ["to"],
};

// A commit and a new branch on HEAD leave the working tree as it is, and a stored tree depends on nothing else.
const gitWrites = new Set([
	"checkout",
	"clone",
	"init_new",
	"merge",
	"pull_lfs_objects",
	"recover",
	"reset",
	"restore",
	"set_head",
	"stash",
	"stash_apply",
	"stash_restore",
]);

type WasmArgs = {
	scope?: { kind: string; root?: string };
	path?: string;
	from?: string;
	to?: string;
	repoPath?: string;
	opts?: { to?: string };
};

const absolute = (root: string, path: string): string => {
	const parts: string[] = [];
	for (const part of (path.startsWith("/") ? path : `${root}/${path}`).split("/")) {
		if (part === "..") parts.pop();
		else if (part && part !== ".") parts.push(part);
	}
	return `/${parts.join("/")}`;
};

export const withWebCatalogChanges = async <T>(
	namespace: "fs" | "git",
	command: string,
	args: WasmArgs,
	run: () => Promise<T>,
): Promise<T> => {
	if (!navigator.locks) return run();

	const paths =
		namespace === "fs"
			? args.scope?.kind === "disk"
				? (fsTargets[command] ?? []).flatMap((key) =>
						args[key] == null ? [] : [absolute(args.scope.root ?? "", args[key])],
					)
				: []
			: gitWrites.has(command)
				? [args.repoPath ?? args.opts?.to ?? "/mnt"]
				: [];
	const affected = paths.filter((path) => path === "/" || path === "/mnt" || isWebWorkspacePath(path));
	if (!affected.length) return run();

	if (namespace === "git") return withGitOperation(affected, run);
	if (writesOutsideTrees(command, affected)) return withAttachmentWrite(affected, run);
	return withWebFiles("exclusive", async () => {
		await requestData({ kind: "dirty", paths: affected });
		return run();
	});
};

const treeFile = /\.(md|markdown|ya?ml)$/i;
const writesOutsideTrees = (command: string, paths: string[]) =>
	(command === "write_file" || command === "append_file") && paths.every((path) => !treeFile.test(path));

/**
 * No stored tree holds an attachment, so its write, which can take as long as an upload, runs without the lock on the
 * files. A pass of the index that ran during it is not confirmed for this file: the mark is set again after the write.
 */
const withAttachmentWrite = async <T>(paths: string[], run: () => Promise<T>): Promise<T> => {
	const mark = () => withWebFiles("exclusive", () => requestData({ kind: "dirty", paths }));
	await mark();
	try {
		return await run();
	} finally {
		await mark();
	}
};

/**
 * A clone or a checkout can run for minutes: the lock on the files is held only while the operation is recorded as
 * pending and while it is marked done. Until then no pass is confirmed and no tree it touches is kept.
 */
const withGitOperation = <T>(paths: string[], run: () => Promise<T>): Promise<T> => {
	const op = crypto.randomUUID();
	return navigator.locks.request(`${GIT_OP_LOCK}${op}`, async () => {
		await withWebFiles("exclusive", () => requestData({ kind: "git-start", op, paths }));
		try {
			return await run();
		} finally {
			await withWebFiles("exclusive", () => requestData({ kind: "git-end", op, paths }));
		}
	});
};
