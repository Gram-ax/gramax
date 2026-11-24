import rustCall from "@app/resolveModule/rustcall";
import { listFiles, status } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";

jest.mock("@app/resolveModule/rustcall", () => {
	const mock = { default: jest.fn() };
	Object.defineProperty(mock, "__esModule", { value: true });
	return mock;
});

test("keeps native status arguments in the generated binding order", async () => {
	jest.mocked(rustCall).mockResolvedValue([]);

	await status({ index: true, repoPath: "repo", withArticleConflicts: true, withStats: false });

	const args = jest.mocked(rustCall).mock.calls[0][1];
	expect(Object.keys(args)).toEqual(["repoPath", "index", "withStats", "withArticleConflicts"]);
});

// The node binding takes these positionally (`nativeCall` spreads `Object.values`), and it is the one
// binding whose order differs from tauri and wasm: `scope` before `path`.
test("keeps native list-files arguments in the generated binding order", async () => {
	jest.mocked(rustCall).mockClear().mockResolvedValue([]);

	await listFiles({ path: "docs", repoPath: "repo", scope: "HEAD" });

	const args = jest.mocked(rustCall).mock.calls[0][1];
	expect(Object.keys(args)).toEqual(["repoPath", "scope", "path"]);
});
