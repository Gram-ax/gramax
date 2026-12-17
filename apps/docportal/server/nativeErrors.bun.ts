/**
 * Run by `bun test`, not by jest, and against the real native module: under Bun a napi error has no stack, under Node
 * it has, so what jest sees says nothing of the portal.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call } from "@app/resolveModule/rustcall/docportal";
import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";

const failureOf = (reading: Promise<unknown>) => reading.catch((e) => e) as Promise<LibGit2Error>;

describe("native errors under Bun", () => {
	let repo: string;

	beforeAll(() => {
		repo = mkdtempSync(join(tmpdir(), "gx-native-errors-"));
		writeFileSync(join(repo, "present.md"), "present");
		const git = (...args: string[]) =>
			execFileSync("git", ["-c", "user.name=e2e", "-c", "user.email=e2e@example.test", ...args], { cwd: repo });
		git("init", "-q");
		git("add", "-A");
		git("commit", "-q", "-m", "catalog");
	});

	afterAll(() => rmSync(repo, { recursive: true, force: true }));

	test("a file missing from a git tree reads as not found through fs", async () => {
		const scope = { kind: "git", repo, scope: "HEAD" };

		const error = await failureOf(call("fs.read_file", { scope, path: "missing.pdf" }));

		expect(error).toBeInstanceOf(LibGit2Error);
		expect(error.code).toBe(GitErrorCode.FileNotFoundError);
	});

	test("a file missing from a git tree reads as not found through git", async () => {
		const error = await failureOf(
			call("git.git_read_file", { repoPath: repo, scope: "HEAD", path: "missing.pdf" }),
		);

		expect(error).toBeInstanceOf(LibGit2Error);
		expect(error.code).toBe(GitErrorCode.FileNotFoundError);
	});

	test("a file missing from disk reads as not found", async () => {
		const scope = { kind: "disk", root: repo };

		const error = await failureOf(call("fs.read_file", { scope, path: "missing.pdf" }));

		expect(isNotFound(error)).toBe(true);
	});

	test("a file present in a git tree reads", async () => {
		const scope = { kind: "git", repo, scope: "HEAD" };

		const bytes = await call<Uint8Array>("fs.read_file", { scope, path: "present.md" });

		expect(Buffer.from(bytes).toString()).toBe("present");
	});
});
