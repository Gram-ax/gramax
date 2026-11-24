import { readdirSync, readFileSync, readlinkSync, realpathSync } from "node:fs";
import { connect } from "node:net";

/** `command` and `cwd` are `null` where this user may not read them. */
export type ProcessInfo = { pid: number; ppid: number | null; command: string | null; cwd: string | null };

const isLinux = process.platform === "linux";
const isDarwin = process.platform === "darwin";
export const canInspectProcesses = isLinux || isDarwin;
const LSOF = "/usr/sbin/lsof";
const PS = "/bin/ps";

const readText = (path: string): string | null => {
	try {
		return readFileSync(path, "utf8");
	} catch {
		return null;
	}
};

const readLink = (path: string): string | null => {
	try {
		return readlinkSync(path);
	} catch {
		return null;
	}
};

const output = (command: string[]): string | null => {
	try {
		return Bun.spawnSync(command, { stderr: "ignore" }).stdout.toString();
	} catch {
		return null;
	}
};

const pidList = (text: string): number[] => [
	...new Set(
		text
			.split("\n")
			.map((line) => Number.parseInt(line, 10))
			.filter(Number.isFinite),
	),
];

const linuxPidsWithOpen = (isTarget: (link: string) => boolean): number[] => {
	const pids: number[] = [];
	for (const entry of readdirSync("/proc")) {
		if (!/^\d+$/.test(entry)) continue;
		let fds: string[];
		try {
			fds = readdirSync(`/proc/${entry}/fd`);
		} catch {
			continue;
		}
		if (fds.some((fd) => isTarget(readLink(`/proc/${entry}/fd/${fd}`) ?? ""))) pids.push(Number(entry));
	}
	return pids;
};

const linuxListenerInodes = (port: number): Set<string> | null => {
	const tables = ["/proc/net/tcp", "/proc/net/tcp6"].map(readText).filter((t): t is string => t !== null);
	if (!tables.length) return null;
	const inodes = new Set<string>();
	for (const line of tables.flatMap((t) => t.split("\n").slice(1))) {
		const [, local, , state, , , , , , inode] = line.trim().split(/\s+/);
		if (state === "0A" && Number.parseInt(local?.split(":")[1] ?? "", 16) === port) inodes.add(inode);
	}
	return inodes;
};

/** `null` means this platform gives no way to tell. */
export function listenerPids(port: number): number[] | null {
	if (isLinux) {
		const inodes = linuxListenerInodes(port);
		if (!inodes) return null;
		if (!inodes.size) return [];
		return linuxPidsWithOpen((link) => inodes.has(link.replace(/^socket:\[(\d+)\]$/, "$1")));
	}
	if (!isDarwin) return null;
	const out = output([LSOF, "-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"]);
	return out === null ? null : pidList(out);
}

/** `null` means this platform gives no way to tell. */
export function pidsHoldingFile(path: string): number[] | null {
	if (isLinux) {
		let target: string;
		try {
			target = realpathSync(path);
		} catch {
			return [];
		}
		return linuxPidsWithOpen((link) => link === target);
	}
	if (!isDarwin) return null;
	const out = output([LSOF, "-t", "--", path]);
	return out === null ? null : pidList(out);
}

const linuxParent = (pid: number): number | null => {
	const stat = readText(`/proc/${pid}/stat`);
	if (!stat) return null;
	const ppid = Number.parseInt(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1], 10);
	return Number.isFinite(ppid) ? ppid : null;
};

const darwinParents = (): Map<number, number> => {
	const parents = new Map<number, number>();
	for (const line of (output([PS, "-A", "-o", "pid=,ppid="]) ?? "").split("\n")) {
		const [pid, ppid] = line.trim().split(/\s+/).map(Number);
		if (Number.isFinite(pid) && Number.isFinite(ppid)) parents.set(pid, ppid);
	}
	return parents;
};

export function ancestorPids(): number[] {
	const parents = isDarwin ? darwinParents() : null;
	const parentOf = (pid: number) => (parents ? (parents.get(pid) ?? null) : isLinux ? linuxParent(pid) : null);
	const ancestors: number[] = [];
	for (let pid: number | null = process.ppid; pid !== null && pid > 1 && ancestors.length < 64; pid = parentOf(pid))
		ancestors.push(pid);
	return ancestors;
}

export function describeProcess(pid: number): ProcessInfo {
	if (isLinux) {
		const cmdline = readText(`/proc/${pid}/cmdline`);
		return {
			pid,
			ppid: linuxParent(pid),
			command: cmdline ? cmdline.split("\0").join(" ").trim() : null,
			cwd: readLink(`/proc/${pid}/cwd`),
		};
	}
	const [ppid, ...command] = (output([PS, "-o", "ppid=,command=", "-p", String(pid)]) ?? "").trim().split(/\s+/);
	const cwd = output([LSOF, "-a", "-p", String(pid), "-d", "cwd", "-Fn"])
		?.split("\n")
		.find((line) => line.startsWith("n"));
	return {
		pid,
		ppid: ppid ? Number.parseInt(ppid, 10) : null,
		command: command.join(" ") || null,
		cwd: cwd ? cwd.slice(1) : null,
	};
}

export const sameDirectory = (a: string, b: string): boolean => {
	try {
		return realpathSync(a) === realpathSync(b);
	} catch {
		return false;
	}
};

export const isAlive = (pid: number): boolean => {
	try {
		process.kill(pid, 0);
		return true;
	} catch (e) {
		return (e as NodeJS.ErrnoException).code === "EPERM";
	}
};

export async function stopProcess(pid: number, { group = false } = {}): Promise<void> {
	const target = group ? -pid : pid;
	try {
		process.kill(target, "SIGTERM");
	} catch {
		if (!group) return;
		return stopProcess(pid);
	}
	for (let i = 0; i < 20 && isAlive(pid); i++) await Bun.sleep(100);
	try {
		if (isAlive(pid)) process.kill(target, "SIGKILL");
	} catch {}
}

export const portAnswers = (port: number): Promise<boolean> =>
	new Promise((resolve) => {
		const socket = connect({ port, host: "localhost" });
		const done = (answered: boolean) => {
			socket.destroy();
			resolve(answered);
		};
		socket.setTimeout(1000, () => done(false));
		socket.once("connect", () => done(true));
		socket.once("error", () => done(false));
	});
