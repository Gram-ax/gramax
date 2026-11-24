import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AppConfig } from "@app/config/AppConfig";
import { cliCall, hasNativeGit, setNativeModule } from "./cli";
import { parseCommand } from "./index";

const setVersionsEnabled = (enabled: boolean) => {
	global.config = { versioning: { enabled } } as AppConfig;
};

const sandbox = join(tmpdir(), `cli-fs-test-${Date.now()}-${process.pid}`);
const scope = { kind: "disk" as const, root: sandbox };

beforeAll(async () => {
	await fs.rm(sandbox, { recursive: true, force: true });
	await fs.mkdir(sandbox, { recursive: true });
});

afterAll(async () => {
	await fs.rm(sandbox, { recursive: true, force: true });
});

const readUtf8 = async (path: string) => {
	const buf = await cliCall<Uint8Array>("fs.read_file", { scope, path });
	return Buffer.from(buf).toString("utf8");
};

describe("cliCall (cli fs handlers) resolves scope.root + path", () => {
	test("make_dir non-recursive + recursive", async () => {
		await cliCall("fs.make_dir", { scope, path: "a", recursive: false });
		await cliCall("fs.make_dir", { scope, path: "b/c/d", recursive: true });
		expect(await cliCall<boolean>("fs.exists", { scope, path: "a" })).toBe(true);
		expect(await cliCall<boolean>("fs.exists", { scope, path: "b/c/d" })).toBe(true);
	});

	test("write_file + read_file", async () => {
		await cliCall("fs.write_file", { scope, path: "a/file.txt", content: Buffer.from("hello") });
		expect(await readUtf8("a/file.txt")).toBe("hello");
	});

	test("write_file creates parent dirs", async () => {
		await cliCall("fs.write_file", { scope, path: "deep/nested/dir/x.txt", content: Buffer.from("x") });
		expect(await readUtf8("deep/nested/dir/x.txt")).toBe("x");
	});

	test("exists for existing and missing", async () => {
		expect(await cliCall<boolean>("fs.exists", { scope, path: "a/file.txt" })).toBe(true);
		expect(await cliCall<boolean>("fs.exists", { scope, path: "no-such-thing" })).toBe(false);
	});

	test("getstat file", async () => {
		const stat = (await cliCall("fs.getstat", { scope, path: "a/file.txt", followLink: false })) as {
			type: string;
			size: number;
		};
		expect(stat.type).toBe("file");
		expect(stat.size).toBe(5);
	});

	test("getstat dir", async () => {
		const stat = (await cliCall("fs.getstat", { scope, path: "a", followLink: false })) as { type: string };
		expect(stat.type).toBe("dir");
	});

	test("read_dir on relative path", async () => {
		const items = await cliCall<string[]>("fs.read_dir", { scope, path: "a" });
		expect(items).toContain("file.txt");
	});

	test("read_dir on empty path returns root entries", async () => {
		const items = await cliCall<string[]>("fs.read_dir", { scope, path: "" });
		expect(items).toEqual(expect.arrayContaining(["a", "b", "deep"]));
	});

	test("read_dir_stats", async () => {
		const items = (await cliCall("fs.read_dir_stats", { scope, path: "a" })) as Array<{
			name: string;
			type: string;
			size: number;
		}>;
		const file = items.find((i) => i.name === "file.txt");
		expect(file).toBeDefined();
		expect(file!.type).toBe("file");
		expect(file!.size).toBe(5);
	});

	test("copy file", async () => {
		await cliCall("fs.copy", { scope, from: "a/file.txt", to: "a/file-copy.txt" });
		expect(await readUtf8("a/file-copy.txt")).toBe("hello");
	});

	test("copy directory recursive", async () => {
		await cliCall("fs.make_dir", { scope, path: "src-dir/inner", recursive: true });
		await cliCall("fs.write_file", { scope, path: "src-dir/inner/y.txt", content: Buffer.from("y") });
		await cliCall("fs.copy", { scope, from: "src-dir", to: "dst-dir" });
		expect(await readUtf8("dst-dir/inner/y.txt")).toBe("y");
	});

	test("mv file", async () => {
		await cliCall("fs.mv", { scope, from: "a/file-copy.txt", to: "b/c/d/moved.txt" });
		expect(await cliCall<boolean>("fs.exists", { scope, path: "b/c/d/moved.txt" })).toBe(true);
		expect(await cliCall<boolean>("fs.exists", { scope, path: "a/file-copy.txt" })).toBe(false);
	});

	test("rmfile", async () => {
		await cliCall("fs.rmfile", { scope, path: "b/c/d/moved.txt" });
		expect(await cliCall<boolean>("fs.exists", { scope, path: "b/c/d/moved.txt" })).toBe(false);
	});

	test("hardlink (symlink) + read_link", async () => {
		await cliCall("fs.write_file", { scope, path: "a/source.txt", content: Buffer.from("link-target") });
		await cliCall("fs.hardlink", { scope, from: "a/source.txt", to: "a/link.txt" });
		expect(await readUtf8("a/link.txt")).toBe("link-target");
		const target = await cliCall<string>("fs.read_link", { scope, path: "a/link.txt" });
		expect(target).toContain("source.txt");
	});

	test("delete_empty_dirs", async () => {
		await cliCall("fs.make_dir", { scope, path: "empty1/empty2/empty3", recursive: true });
		await cliCall("fs.delete_empty_dirs", { scope, path: "empty1" });
		expect(await cliCall<boolean>("fs.exists", { scope, path: "empty1" })).toBe(false);
	});

	test("delete_empty_dirs preserves dirs with files", async () => {
		await cliCall("fs.make_dir", { scope, path: "keep/sub", recursive: true });
		await cliCall("fs.write_file", { scope, path: "keep/sub/file.txt", content: Buffer.from("x") });
		await cliCall("fs.delete_empty_dirs", { scope, path: "keep" });
		expect(await cliCall<boolean>("fs.exists", { scope, path: "keep/sub/file.txt" })).toBe(true);
	});

	test("remove_dir recursive", async () => {
		await cliCall("fs.make_dir", { scope, path: "rmtree/inner", recursive: true });
		await cliCall("fs.write_file", { scope, path: "rmtree/inner/x.txt", content: Buffer.from("x") });
		await cliCall("fs.remove_dir", { scope, path: "rmtree", recursive: true });
		expect(await cliCall<boolean>("fs.exists", { scope, path: "rmtree" })).toBe(false);
	});

	test("absolute path passes through unchanged", async () => {
		const items = await cliCall<string[]>("fs.read_dir", { scope, path: sandbox });
		expect(items).toEqual(expect.arrayContaining(["a", "b"]));
	});

	test("unknown fs command throws", async () => {
		await expect(cliCall("fs.nope", { scope })).rejects.toThrow(/unknown command/);
	});

	test("missing scope throws", async () => {
		await expect(cliCall("fs.read_dir", { path: "a" })).rejects.toThrow(/unsupported scope/);
	});

	test("without the native module git.is_init returns false", async () => {
		expect(hasNativeGit()).toBe(false);
		expect(await cliCall<boolean>("git.is_init", { repoPath: "/x" })).toBe(false);
	});

	test("without the native module git.<other> throws not-supported", async () => {
		await expect(cliCall("git.clone", {})).rejects.toThrow(/not supported without the native module/);
	});
});

describe("cliCall with a substituted native module", () => {
	const calls: Array<{ cmd: string; args: unknown[] }> = [];
	const fake = {
		is_init: async (...args: unknown[]) => {
			calls.push({ cmd: "is_init", args });
			return true;
		},
		read_file: async (...args: unknown[]) => {
			calls.push({ cmd: "read_file", args });
			return Buffer.from("native");
		},
		pull_lfs_objects: async (...args: unknown[]) => {
			calls.push({ cmd: "pull_lfs_objects", args });
		},
	};

	beforeAll(() => {
		setNativeModule(fake);
		setVersionsEnabled(false);
	});
	afterAll(() => {
		setNativeModule(null);
		delete global.config;
	});

	test("module present but --versions off: hasNativeGit is true, calls still bypass it", async () => {
		expect(hasNativeGit()).toBe(true);
		expect(await cliCall<boolean>("git.is_init", { repoPath: "/x" })).toBe(false);
		expect(await cliCall<boolean>("fs.exists", { scope, path: "a" })).toBe(true);
		expect(calls).toHaveLength(0);
	});

	test("module present but --versions off: an LFS pull still goes to the module", async () => {
		// Otherwise a single-site build of a clone without git-lfs ships pointers instead of its files.
		await cliCall("git.pull_lfs_objects", { repoPath: "/x", paths: ["img.png"] });
		expect(calls).toEqual([{ cmd: "pull_lfs_objects", args: ["/x", ["img.png"], undefined, undefined] }]);
	});

	test("with --versions git goes to the module", async () => {
		setVersionsEnabled(true);
		expect(await cliCall<boolean>("git.is_init", { repoPath: "/x" })).toBe(true);
		expect(calls.at(-1)).toMatchObject({ cmd: "is_init", args: ["/x", undefined, undefined] });
	});

	test("with --versions an fs read of a git tree goes to the module, with positional args", async () => {
		const buf = await cliCall<Uint8Array>("fs.read_file", {
			scope: { kind: "git", repo: "/x", scope: "HEAD" },
			path: "home.md",
		});
		expect(Buffer.from(buf).toString("utf8")).toBe("native");

		const call = calls.at(-1);
		expect(call.cmd).toBe("read_file");
		expect(JSON.parse(call.args[0] as string)).toMatchObject({ kind: "git", repo: "/x" });
		expect(call.args[1]).toBe("home.md");
	});

	test("with --versions ordinary disk work still goes to fs/promises", async () => {
		// The module is here for git. Sending the plain filesystem through it too made a versioned build
		// behave unlike an unversioned one where versions have no say -- a copy onto an existing
		// destination refused, a read of a missing file answered with something the writer wrote back.
		const before = calls.length;
		expect(await cliCall<boolean>("fs.exists", { scope, path: "a" })).toBe(true);
		expect(await cliCall<boolean>("fs.exists", { scope, path: "nope" })).toBe(false);
		expect(calls).toHaveLength(before);
	});

	test("setNativeModule(null) restores the fs/promises path", async () => {
		setNativeModule(null);
		expect(hasNativeGit()).toBe(false);
		expect(await cliCall<boolean>("git.is_init", { repoPath: "/x" })).toBe(false);
		expect(await cliCall<boolean>("fs.exists", { scope, path: "a" })).toBe(true);
	});
});

describe("parseCommand", () => {
	test("splits namespace and subcommand", () => {
		expect(parseCommand("fs.read_file")).toEqual(["fs", "read_file"]);
		expect(parseCommand("git.clone")).toEqual(["git", "clone"]);
	});

	test("subcommand may contain dots", () => {
		expect(parseCommand("fs.read.file")).toEqual(["fs", "read.file"]);
	});

	test("rejects unknown namespace", () => {
		expect(() => parseCommand("xyz.foo")).toThrow(/unknown namespace/);
	});

	test("rejects unnamespaced command", () => {
		expect(() => parseCommand("read_file")).toThrow(/must be namespaced/);
		expect(() => parseCommand(".read_file")).toThrow(/must be namespaced/);
	});

	test("rejects empty subcommand", () => {
		expect(() => parseCommand("fs.")).toThrow(/empty subcommand/);
	});
});

describe("gramax-cli check and build leave the folder around the catalog as it was", () => {
	test("a workspace config is never written, other files are", async () => {
		setVersionsEnabled(false);
		await cliCall("fs.write_file", { scope, path: "space/workspace.yaml", content: Buffer.from("name: Gramax") });
		await cliCall("fs.write_file", { scope, path: "space/other.yaml", content: Buffer.from("kept") });
		expect(await cliCall<boolean>("fs.exists", { scope, path: "space/workspace.yaml" })).toBe(false);
		expect(await readUtf8("space/other.yaml")).toBe("kept");
	});
});
