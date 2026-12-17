import { getConfig } from "@app/config/AppConfig";
import { WORKSPACE_CONFIG_FILENAME } from "@app/config/const";
import * as fs from "fs/promises";
import * as path from "path";
import { parseCommand, type RustCallFn, type RustCallOptions } from "./index";
import { createNativeCall, type NativeModule } from "./nativeCall";

type DiskScope = { kind: "disk"; root: string };

const decorate = (kind: "file" | "dir" | "symbolic", size: number, ctimeMs: number, mtimeMs: number) => ({
	type: kind,
	size,
	ctimeMs,
	mtimeMs,
});

const toStat = async (p: string, followLink: boolean) => {
	const s = followLink ? await fs.stat(p) : await fs.lstat(p);
	const kind = s.isDirectory() ? "dir" : s.isSymbolicLink() ? "symbolic" : "file";
	return decorate(kind, Number(s.size), Number(s.ctimeMs), Number(s.mtimeMs));
};

const resolveDisk = (scope: unknown, rel: string): string => {
	const s = scope as DiskScope | undefined;
	if (s?.kind !== "disk") throw new Error(`fs cli call: unsupported scope ${JSON.stringify(scope)}`);
	const root = s.root || "";
	if (!rel) return root;
	if (path.isAbsolute(rel)) return rel;
	if (!root) return rel;
	return path.join(root, rel);
};

// biome-ignore lint/suspicious/noExplicitAny: handler arg shapes vary
const fsHandlers: Record<string, (args: any) => Promise<any>> = {
	exists: async ({ scope, path: p }) => {
		try {
			await fs.access(resolveDisk(scope, p));
			return true;
		} catch {
			return false;
		}
	},
	getstat: ({ scope, path: p, followLink }) => toStat(resolveDisk(scope, p), !!followLink),
	read_dir: async ({ scope, path: p }) => fs.readdir(resolveDisk(scope, p)),
	read_dir_stats: async ({ scope, path: p }) => {
		const abs = resolveDisk(scope, p);
		const entries = await fs.readdir(abs);
		return Promise.all(
			entries.map(async (name) => ({
				name,
				...(await toStat(path.join(abs, name), false)),
			})),
		);
	},
	read_link: ({ scope, path: p }) => fs.readlink(resolveDisk(scope, p)),
	read_file: async ({ scope, path: p }) => {
		const buf = await fs.readFile(resolveDisk(scope, p));
		return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
	},
	write_file: async ({ scope, path: p, content }) => {
		const abs = resolveDisk(scope, p);
		await fs.mkdir(path.dirname(abs), { recursive: true });
		await fs.writeFile(abs, content);
	},
	make_dir: ({ scope, path: p, recursive }) => fs.mkdir(resolveDisk(scope, p), { recursive: !!recursive }),
	remove_dir: ({ scope, path: p, recursive }) =>
		fs.rm(resolveDisk(scope, p), { recursive: !!recursive, force: false }),
	rmfile: ({ scope, path: p }) => fs.unlink(resolveDisk(scope, p)),
	hardlink: ({ scope, from, to }) => fs.symlink(resolveDisk(scope, from), resolveDisk(scope, to)),
	copy: async ({ scope, from, to }) => {
		const absFrom = resolveDisk(scope, from);
		const absTo = resolveDisk(scope, to);
		const stat = await fs.lstat(absFrom);
		if (stat.isDirectory()) await fs.cp(absFrom, absTo, { recursive: true });
		else await fs.copyFile(absFrom, absTo);
	},
	mv: async ({ scope, from, to }) => {
		const absFrom = resolveDisk(scope, from);
		const absTo = resolveDisk(scope, to);
		await fs.mkdir(path.dirname(absTo), { recursive: true });
		await fs.rename(absFrom, absTo);
	},
	delete_empty_dirs: async ({ scope, path: p }) => {
		const walk = async (dir: string) => {
			let entries: string[];
			try {
				entries = await fs.readdir(dir);
			} catch {
				return;
			}
			for (const name of entries) {
				if (name === ".git") continue;
				const child = path.join(dir, name);
				const st = await fs.lstat(child);
				if (st.isDirectory()) await walk(child);
			}
			try {
				const remaining = await fs.readdir(dir);
				if (remaining.length === 0) await fs.rmdir(dir);
			} catch {}
		};
		await walk(resolveDisk(scope, p));
	},
};

let nativeCall: RustCallFn | null = null;

/**
 * The CLI entry point loads the optional package `gramax-core-native` and hands it over here. It exists for
 * linux-x64-glibc only — where it does not load, `null` keeps the fs/promises handlers below, and git
 * stays unavailable.
 */
export const setNativeModule = (native: NativeModule | null) => {
	nativeCall = native ? createNativeCall(native) : null;
};

export const hasNativeGit = () => !!nativeCall;

export const cliCall = async <O>(
	command: string,
	// biome-ignore lint/suspicious/noExplicitAny: args vary
	args: Record<string, unknown> = {} as any,
	_opts?: RustCallOptions,
): Promise<O> => {
	const [namespace, cmd] = parseCommand(command);
	const handler = namespace === "git" ? undefined : fsHandlers[cmd];
	const readsTheDisk = (args as { scope?: { kind?: string } })?.scope?.kind === "disk";

	// Only a `--versions` build goes through the module: with git awake, page data changes even for a
	// single-site build (repositoryError, link.status), and without the flag the output must not move.
	//
	// And only for what the module is here for -- git, including an fs read against a git tree, which the
	// handlers below cannot serve. Ordinary disk work stays on them: routing it through the module too
	// made a versioned build differ from an unversioned one in ways that have nothing to do with versions
	// -- a copy onto an existing destination refused outright, a read of a missing file answered with a
	// value the writer then wrote back.
	//
	// An LFS pull is the exception: it touches `.git/lfs` and the pointer it was asked for and nothing a
	// page is made of, and without it a single-site build ships a clone's pointers instead of its files.
	// The CLI works on the user's catalog and leaves the folder around it as it was: opening the catalog
	// makes WorkspaceManager save a workspace config next to it, and the CLI drops that write.
	if (readsTheDisk && cmd === "write_file" && path.basename(String(args.path ?? "")) === WORKSPACE_CONFIG_FILENAME)
		return undefined as O;

	// The CLI checks the source directory before loading gramax.config.yaml.
	if (
		nativeCall &&
		!(handler && readsTheDisk) &&
		(command === "git.pull_lfs_objects" || getConfig().versioning.enabled)
	)
		return nativeCall<O>(command, args);

	if (namespace === "git") {
		if (cmd === "is_init") return false as O;
		throw new Error("git call not supported without the native module");
	}
	if (!handler) throw new Error(`fs cli call: unknown command ${cmd}`);
	return (await handler(args)) as O;
};
