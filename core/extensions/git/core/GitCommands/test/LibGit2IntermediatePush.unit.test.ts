import { clone, createCancelToken, push, recover } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";

const mockRustCall = jest.fn();

jest.mock("@app/resolveModule/rustcall", () => ({
	// biome-ignore lint/style/useNamingConvention: the ES module interop flag jest expects
	__esModule: true,
	default: (...args: unknown[]) => mockRustCall(...args),
}));

const creds = { authorName: "test", authorEmail: "test@test.test", accessToken: "token" };

const pushArgs = { repoPath: "/repo", creds, opts: { cancelToken: 42, force: false } };
const cloneArgs = { creds, opts: { url: "https://example.test/repo.git", to: "/repo", cancelToken: 42 } };
const recoverArgs = { repoPath: "/repo", creds, cancelToken: 42 };

describe("LibGit2IntermediateCommands hands the progress handler to the call itself", () => {
	beforeEach(() => mockRustCall.mockReset());

	test.each<[string, object, (onProgress: () => void) => Promise<void>]>([
		["git.push", pushArgs, (onProgress) => push(pushArgs, onProgress)],
		["git.clone", cloneArgs, (onProgress) => clone(cloneArgs, onProgress)],
		["git.recover", recoverArgs, (onProgress) => recover(recoverArgs, onProgress)],
	])("%s", async (command, args, call) => {
		const onProgress = jest.fn();

		await call(onProgress);

		expect(mockRustCall).toHaveBeenCalledTimes(1);
		expect(mockRustCall).toHaveBeenCalledWith(command, args, { onProgress });
	});
});

describe("createCancelToken", () => {
	test("is a nonzero integer that fits u32", () => {
		for (let i = 0; i < 100; i++) {
			const token = createCancelToken();
			expect(Number.isInteger(token)).toBe(true);
			expect(token).toBeGreaterThan(0);
			expect(token).toBeLessThanOrEqual(0xffffffff);
		}
	});
});
