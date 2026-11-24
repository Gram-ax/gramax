/**
 * Run by `bun test`, not by jest, and against the real native module: every test elsewhere stops short of the napi
 * object, which is what refused these options on the portal.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call } from "@app/resolveModule/rustcall/docportal";

describe("native gc under Bun", () => {
	let repoPath: string;

	beforeAll(() => {
		repoPath = mkdtempSync(join(tmpdir(), "gx-native-gc-"));
		writeFileSync(join(repoPath, "article.md"), "article");
		const git = (...args: string[]) =>
			execFileSync("git", ["-c", "user.name=e2e", "-c", "user.email=e2e@example.test", ...args], {
				cwd: repoPath,
			});
		git("init", "-q");
		git("add", "-A");
		git("commit", "-q", "-m", "catalog");
	});

	afterAll(() => rmSync(repoPath, { recursive: true, force: true }));

	test("auto-pull's options reach the merge of pack files", async () => {
		await expect(
			call("git.gc", { repoPath, opts: { packFilesLimit: 50, packsOnly: true } }),
		).resolves.toBeDefined();
	});

	test("the options of a publish reach the collection", async () => {
		await expect(call("git.gc", { repoPath, opts: { looseObjectsLimit: 1000 } })).resolves.toBeDefined();
	});
});
