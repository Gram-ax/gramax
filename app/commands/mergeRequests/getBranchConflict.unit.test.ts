import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import getBranchConflict from "./getBranchConflict";

const THEIRS = "c".repeat(40);
const PATH = "tarify/debet.md";

const setup = (files: Record<string, string>) => {
	const readFile = jest.fn(async (path: { value: string }, scope: unknown) => {
		const key = `${JSON.stringify(scope)}:${path.value}`;
		if (!(key in files))
			throw Object.assign(new LibGit2Error("git", "not found", 0, 4, 3), {
				code: GitErrorCode.FileNotFoundError,
			});
		return new TextEncoder().encode(files[key]).buffer;
	});
	const gvc = {
		readFile,
		getAllBranches: async () => [{ getData: () => ({ name: "tarify-2027", lastCommitOid: THEIRS }) }],
	};
	Reflect.set(getBranchConflict, "_app", {
		wm: { current: () => ({ getContextlessCatalog: async () => ({ repo: { gvc } }) }) },
	});
	return () => getBranchConflict.do({ catalogName: "docs", path: PATH, branch: "tarify-2027" });
};

// The conflict check merges with the remote branch, which the web clone may not have locally: a branch
// name read as a local reference failed with «reference 'refs/tags/origin/tarify-2027' not found».
test("reads the other side at the last commit of the conflicting branch", async () => {
	const run = setup({
		[`"HEAD":${PATH}`]: "Золотая: 0 ₽ при покупках от 30 000 ₽",
		[`{"commit":"${THEIRS}"}:${PATH}`]: "Золотая: 199 ₽",
	});

	expect(await run()).toEqual({
		path: PATH,
		mine: "Золотая: 0 ₽ при покупках от 30 000 ₽",
		incoming: "Золотая: 199 ₽",
	});
});

test("shows a side that deleted the file as absent", async () => {
	const run = setup({ [`"HEAD":${PATH}`]: "Золотая: 0 ₽" });

	expect(await run()).toEqual({ path: PATH, mine: "Золотая: 0 ₽", incoming: null });
});
