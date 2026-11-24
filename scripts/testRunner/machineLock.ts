import { dlopen, FFIType, read } from "bun:ffi";
import { closeSync, constants, fstatSync, openSync, statSync } from "node:fs";
import { errnoName, flockOutcome } from "./flockOutcome";
import { ancestorPids, describeProcess, pidsHoldingFile } from "./processes";

export type MachineLock = { release: () => void };

/** 0 when the lock was taken, `errno` otherwise. */
type TryFlock = (fd: number) => number;

type LockAttempt = { fd: number } | "busy" | { failure: string };

type AcquireOptions = {
	timeoutMs: number;
	onWait: (holders: string) => void;
	onUnavailable: (reason: string) => void;
};

const LOCK_EX = 2;
const LOCK_NB = 4;
const O_CLOEXEC = process.platform === "darwin" ? 0x1000000 : 0o2000000;
const LIBC = process.platform === "darwin" ? "/usr/lib/libSystem.B.dylib" : "libc.so.6";
const ERRNO_LOCATION = process.platform === "darwin" ? "__error" : "__errno_location";
// O_CLOEXEC: a child that inherits the descriptor, such as the daemonised mock server, would keep the lock after we die.
// O_NONBLOCK: opening the lock file must not wait, whatever sits at the path.
const OPEN_FLAGS = constants.O_RDONLY | constants.O_CREAT | constants.O_NONBLOCK | O_CLOEXEC;

const NO_LOCK: MachineLock = { release: () => {} };

const loadFlock = (): TryFlock => {
	const libc = dlopen(LIBC, { flock: { args: [FFIType.i32, FFIType.i32], returns: FFIType.i32 } }).symbols;
	const errnoLib = dlopen(LIBC, { [ERRNO_LOCATION]: { args: [], returns: FFIType.ptr } }).symbols;
	// errno is thread-local, and this thread is the only one that calls flock.
	const errno = errnoLib[ERRNO_LOCATION]();
	if (errno === null) throw new Error(`${ERRNO_LOCATION}() returned no address`);
	return (fd) => (libc.flock(fd, LOCK_EX | LOCK_NB) === 0 ? 0 : read.i32(errno, 0));
};

// `lockf` without `-k` unlinks the file while still holding it: a lock on the unlinked inode excludes nobody.
const isStillAt = (path: string, fd: number): boolean => {
	try {
		const linked = statSync(path);
		const opened = fstatSync(fd);
		return linked.ino === opened.ino && linked.dev === opened.dev;
	} catch {
		return false;
	}
};

const tryLock = (path: string, flock: TryFlock): LockAttempt => {
	let fd: number;
	try {
		fd = openSync(path, OPEN_FLAGS, 0o666);
	} catch (e) {
		return { failure: `cannot open it: ${e instanceof Error ? e.message : String(e)}` };
	}
	const errno = flock(fd);
	const outcome = flockOutcome(errno);
	if (outcome === "acquired" && isStillAt(path, fd)) return { fd };
	closeSync(fd);
	return outcome === "failed" ? { failure: `flock failed with ${errnoName(errno)}` } : "busy";
};

const heldByAncestor = (path: string): boolean => {
	const holders = pidsHoldingFile(path);
	if (!holders?.length) return false;
	const ancestors = new Set(ancestorPids());
	return holders.some((pid) => ancestors.has(pid));
};

const describeHolders = (path: string): string =>
	(pidsHoldingFile(path) ?? []).map((pid) => `pid ${pid} (${describeProcess(pid).command ?? "?"})`).join(", ") ||
	"another process";

/**
 * Exclusive `flock(2)` lock on `path`, the same lock `lockf(1)` and `flock(1)` take, so runs wrapped in either queue
 * with this one. A lock held by one of our ancestors counts as ours. The kernel drops it when the process dies.
 */
export async function acquireMachineLock(path: string, options: AcquireOptions): Promise<MachineLock> {
	if (process.platform !== "darwin" && process.platform !== "linux") return NO_LOCK;
	if (heldByAncestor(path)) return NO_LOCK;

	let flock: TryFlock;
	try {
		flock = loadFlock();
	} catch (e) {
		options.onUnavailable(e instanceof Error ? e.message : String(e));
		return NO_LOCK;
	}

	let attempt = tryLock(path, flock);
	if (attempt === "busy") options.onWait(describeHolders(path));
	const deadline = Date.now() + options.timeoutMs;
	while (attempt === "busy") {
		if (Date.now() > deadline)
			throw new Error(
				`${path} is still held after ${options.timeoutMs / 60_000} min by ${describeHolders(path)}`,
			);
		await Bun.sleep(250);
		attempt = tryLock(path, flock);
	}
	if ("failure" in attempt) {
		options.onUnavailable(attempt.failure);
		return NO_LOCK;
	}

	let held: number | null = attempt.fd;
	return {
		release: () => {
			if (held === null) return;
			closeSync(held);
			held = null;
		},
	};
}
