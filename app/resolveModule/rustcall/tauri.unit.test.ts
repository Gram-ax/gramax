import IoError from "@core/FileProvider/DiskFileProvider/DFPIOError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import { convertFileSrc } from "@tauri-apps/api/core";
import { attachRunning, listRunning } from "./running";
import { attachRunning as attachTauriCall, call, type HubEvent } from "./tauri";

type ChannelStub = { onmessage: (event: HubEvent) => void };
type InvokeArgs = Record<string, unknown> & { onProgress?: ChannelStub };

const mockInvoke = jest.fn<Promise<unknown>, [string, InvokeArgs?]>();

jest.mock("../../../apps/tauri/src/window/commands", () => ({
	invoke: (cmd: string, args?: InvokeArgs) => mockInvoke(cmd, args),
}));

jest.mock("@tauri-apps/api/core", () => ({
	convertFileSrc: jest.fn(),
	Channel: class {
		constructor(public onmessage: (event: unknown) => void) {}
	},
}));

const pushArgs = () => ({ repoPath: "/repo", opts: { cancelToken: 42, force: false } });
const progress = { type: "push", data: { id: 42, phase: "uploading" } };
const gitError = { subset: 1, class: 12, code: 1, message: "failed to connect" };
const operation = { id: 42, kind: "push" as const, repoPath: "/repo" };

const END: HubEvent = { event: "end", data: { error: null } };
const settled = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => mockInvoke.mockReset());

describe("tauri call with a progress handler", () => {
	test("hands the command a channel that forwards progress and keeps the end to itself", async () => {
		const onProgress = jest.fn();
		const args = pushArgs();
		mockInvoke.mockImplementation(async (_cmd, invokeArgs) => {
			invokeArgs.onProgress.onmessage({ event: "progress", data: progress });
			invokeArgs.onProgress.onmessage(END);
		});

		await call("git.push", args, { onProgress });

		expect(mockInvoke).toHaveBeenCalledWith(
			"plugin:plugin-gramax-core|push",
			expect.objectContaining({ ...args, onProgress: expect.anything() }),
		);
		expect(onProgress.mock.calls).toEqual([[progress]]);
		expect(args).toEqual(pushArgs());
	});

	test("passes no channel when nobody listens", async () => {
		const args = pushArgs();
		mockInvoke.mockResolvedValue(undefined);

		await call("git.push", args);
		await call("git.push", args, {});

		expect(mockInvoke.mock.calls).toEqual([
			["plugin:plugin-gramax-core|push", args],
			["plugin:plugin-gramax-core|push", args],
		]);
		expect(args).toEqual(pushArgs());
	});

	test("a refused command is a LibGit2Error of that command", async () => {
		mockInvoke.mockRejectedValue(gitError);

		const error = await call("git.push", pushArgs(), { onProgress: jest.fn() }).catch((err) => err);

		expect(error).toBeInstanceOf(LibGit2Error);
		expect(error).toMatchObject({ command: "push", klass: 12, rawCode: 1, reason: "failed to connect" });
	});
});

describe("tauri attach to a running call", () => {
	test("forwards progress and resolves once the call ends", async () => {
		const onProgress = jest.fn();
		let channel: ChannelStub;
		mockInvoke.mockImplementation(async (_cmd, invokeArgs) => {
			channel = invokeArgs.onProgress;
			return true;
		});
		let result: boolean | undefined;

		const pending = attachTauriCall(operation, { onProgress }).then((attached) => (result = attached));
		await settled();
		channel.onmessage({ event: "progress", data: progress });
		await settled();
		expect(result).toBeUndefined();
		channel.onmessage(END);

		await expect(pending).resolves.toBe(true);
		expect(mockInvoke).toHaveBeenCalledWith(
			"plugin:plugin-gramax-core|attach_operation",
			expect.objectContaining({ id: 42 }),
		);
		expect(onProgress.mock.calls).toEqual([[progress]]);
	});

	test("an end that comes before the answer of the command is not lost", async () => {
		mockInvoke.mockImplementation(async (_cmd, invokeArgs) => {
			invokeArgs.onProgress.onmessage(END);
			return true;
		});

		await expect(attachTauriCall(operation, {})).resolves.toBe(true);
	});

	test("answers false when the call is already over", async () => {
		mockInvoke.mockResolvedValue(false);

		await expect(attachTauriCall(operation, { onProgress: jest.fn() })).resolves.toBe(false);
	});

	test("rejects with the LibGit2Error of the call that failed", async () => {
		mockInvoke.mockImplementation(async (_cmd, invokeArgs) => {
			invokeArgs.onProgress.onmessage({ event: "end", data: { error: gitError } });
			return true;
		});

		const error = await attachTauriCall(operation, {}).catch((err) => err);

		expect(error).toBeInstanceOf(LibGit2Error);
		expect(error).toMatchObject({ command: "push", klass: 12, rawCode: 1, reason: "failed to connect" });
		expect(error.message).toContain("/repo");
	});
});

describe("tauri reads over the gx-fs protocol", () => {
	const path = "docs/space/ai-open-source/agent.md";
	const originalFetch = globalThis.fetch;
	const mockFetch = jest.fn<Promise<Response>, [string, RequestInit?]>();
	// The gx-fs handler (plugin-gramax-core/src/lib.rs) decodes the address path once.
	const pathTheHandlerReads = () => decodeURIComponent(new URL(mockFetch.mock.calls[0][0]).pathname.slice(1));

	beforeEach(() => {
		// As Tauri builds it: the path is encoded into the address here already.
		jest.mocked(convertFileSrc).mockImplementation(
			(file, protocol) => `${protocol}://localhost/${encodeURIComponent(file)}`,
		);
		mockFetch.mockReset().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) } as Response);
		globalThis.fetch = mockFetch as unknown as typeof fetch;
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
	});

	test("a file of a commit is asked by its path as it is", async () => {
		await call("git.git_read_file", { repoPath: "/repo", scope: { commit: "6a5bbc4d" }, path });

		expect(pathTheHandlerReads()).toBe(path);
	});

	test("a file of the disk is asked by its path as it is", async () => {
		await call("fs.read_file", { scope: { kind: "disk", root: "/workspace" }, path });

		expect(pathTheHandlerReads()).toBe(path);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(mockInvoke).not.toHaveBeenCalled();
	});

	test("an optional read uses one invocation and preserves every binary byte", async () => {
		const scope = { kind: "disk", root: "/workspace" };
		const bytes = new Uint8Array([0, 255, 128, 65, 10]).buffer;
		mockInvoke.mockResolvedValue(bytes);

		const result = await call<ArrayBuffer>("fs.read_file", { scope, path }, { expectedNotFound: true });

		expect(Array.from(new Uint8Array(result))).toEqual([0, 255, 128, 65, 10]);

		expect(mockInvoke.mock.calls).toEqual([
			["plugin:plugin-gramax-core|read_file_range", { scope, path, offset: 0, length: null }],
		]);
		expect(mockFetch).not.toHaveBeenCalled();
	});

	test.each(["NotFound", "PermissionDenied"])("an optional read preserves the typed %s error", async (code) => {
		mockInvoke.mockRejectedValue({ name: code, message: "Read refused" });

		const error = await call(
			"fs.read_file",
			{ scope: { kind: "disk", root: "/workspace" }, path },
			{ expectedNotFound: true },
		).catch((error: unknown) => error);

		expect(error).toBeInstanceOf(IoError);
		expect(error).toMatchObject({ code });
		expect(mockInvoke).toHaveBeenCalledTimes(1);
		expect(mockFetch).not.toHaveBeenCalled();
	});

	test("a numeric media range keeps its existing invocation arguments", async () => {
		const args = { scope: { kind: "disk", root: "/workspace" }, path, offset: 5, length: 20 };
		mockInvoke.mockResolvedValue(new ArrayBuffer(20));

		await call("fs.read_file_range", args, { expectedNotFound: true });

		expect(mockInvoke.mock.calls).toEqual([["plugin:plugin-gramax-core|read_file_range", args]]);
		expect(mockFetch).not.toHaveBeenCalled();
	});
});

describe("running calls outside the desktop app", () => {
	test("there are none and nothing is asked", async () => {
		expect(await listRunning()).toEqual([]);
		expect(await attachRunning(operation, { onProgress: jest.fn() })).toBe(false);
		expect(mockInvoke).not.toHaveBeenCalled();
	});
});
