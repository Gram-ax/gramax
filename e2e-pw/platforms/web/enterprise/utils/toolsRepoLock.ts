import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * One holder at a time of something the run's workers share on the stand — across processes, so the lock is a
 * directory: creating it is atomic. `name` tells the shared things apart.
 */
const POLL_MS = 100;

const lockPath = (name: string) => join(tmpdir(), `gramax-e2e-${name}.lock`);

const ownerPid = async (lock: string): Promise<number | null> => {
	try {
		return Number(await readFile(join(lock, "pid"), "utf8"));
	} catch {
		return null;
	}
};

const isAlive = (pid: number): boolean => {
	try {
		process.kill(pid, 0);
		return true;
	} catch (e) {
		return (e as NodeJS.ErrnoException).code === "EPERM";
	}
};

/** Frees a lock its worker died holding; one whose owner has not written its pid yet is left alone. */
const freeIfOwnerDied = async (lock: string): Promise<boolean> => {
	const pid = await ownerPid(lock);
	if (pid === null || isAlive(pid)) return false;
	if ((await ownerPid(lock)) !== pid) return false;
	await rm(lock, { recursive: true, force: true });
	return true;
};

const acquire = async (lock: string): Promise<void> => {
	for (;;) {
		try {
			await mkdir(lock);
			await writeFile(join(lock, "pid"), String(process.pid));
			return;
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
		}
		if (!(await freeIfOwnerDied(lock))) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
};

export const withFileLock = async <T>(name: string, run: () => Promise<T>): Promise<T> => {
	const lock = lockPath(name);
	await acquire(lock);
	try {
		return await run();
	} finally {
		await rm(lock, { recursive: true, force: true });
	}
};

/**
 * One writer at a time on the tools repository, across the run's workers.
 *
 * Every spec that publishes shares one repository, so a publish that syncs first can still meet a commit another
 * worker pushed a moment later. Holding this lock around "sync, then publish" and around every direct commit makes
 * each of them see the head it pushes onto.
 */
export const withToolsRepoLock = <T>(run: () => Promise<T>): Promise<T> => withFileLock("workspace-tools-repo", run);
