/** biome-ignore-all lint/suspicious/noExplicitAny: a stand-in for the wasm worker */
import IoError from "@core/FileProvider/DiskFileProvider/DFPIOError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import t from "@ext/localization/locale/translate";
import { callWasm, dispatchRemoteProgress, onRustWasmCallback } from "./wasm";

type WorkerCall = { callbackId: number; command: string; args: unknown };

const posted: WorkerCall[] = [];

const answer = (call: WorkerCall, ok = true, res: unknown = null) =>
	onRustWasmCallback({ data: { type: "call", callbackId: call.callbackId, ok, res } } as MessageEvent);

const pushArgs = (cancelToken: number) => ({ repoPath: "/repo", opts: { cancelToken, force: false } });
const pushProgress = (id: number) => ({ type: "push", data: { id, phase: "uploading" } });

describe("callWasm progress routing", () => {
	beforeEach(() => {
		posted.length = 0;
		(window as unknown as { wasm: unknown }).wasm = { postMessage: (call: WorkerCall) => posted.push(call) };
	});

	test("the handler gets the events of its call for as long as the call runs", async () => {
		const onProgress = jest.fn();

		dispatchRemoteProgress(pushProgress(42));
		const pending = callWasm("git.push", pushArgs(42), { onProgress });
		dispatchRemoteProgress(pushProgress(42));
		answer(posted[0]);
		await pending;
		dispatchRemoteProgress(pushProgress(42));

		expect(onProgress).toHaveBeenCalledTimes(1);
		expect(onProgress).toHaveBeenCalledWith(pushProgress(42));
	});

	test("concurrent calls keep their own handlers", async () => {
		const first = jest.fn();
		const second = jest.fn();

		const firstCall = callWasm("git.push", pushArgs(1), { onProgress: first });
		const secondCall = callWasm("git.push", pushArgs(2), { onProgress: second });
		dispatchRemoteProgress(pushProgress(1));
		dispatchRemoteProgress(pushProgress(2));
		answer(posted[1]);
		await secondCall;
		dispatchRemoteProgress(pushProgress(1));
		dispatchRemoteProgress(pushProgress(2));
		answer(posted[0]);
		await firstCall;

		expect(first.mock.calls).toEqual([[pushProgress(1)], [pushProgress(1)]]);
		expect(second.mock.calls).toEqual([[pushProgress(2)]]);
	});

	test("the token of a call without `opts` is its own `cancelToken`", async () => {
		const onProgress = jest.fn();

		const pending = callWasm("git.recover", { repoPath: "/repo", cancelToken: 7 }, { onProgress });
		dispatchRemoteProgress({ type: "checkout", data: { id: 7, checkouted: 1, total: 2 } });
		answer(posted[0]);
		await pending;

		expect(onProgress).toHaveBeenCalledTimes(1);
	});

	test("a call with a zero or absent token registers nothing", async () => {
		const onProgress = jest.fn();

		const zero = callWasm("git.push", pushArgs(0), { onProgress });
		const absent = callWasm("git.status", { repoPath: "/repo" }, { onProgress });
		dispatchRemoteProgress(pushProgress(0));
		dispatchRemoteProgress({ type: "download", data: {} });
		dispatchRemoteProgress(undefined);
		answer(posted[0]);
		answer(posted[1]);
		await Promise.all([zero, absent]);

		expect(onProgress).not.toHaveBeenCalled();
	});

	test("a failed call lets go of its handler", async () => {
		const onProgress = jest.fn();

		const pending = callWasm("git.push", pushArgs(42), { onProgress });
		answer(posted[0], false, { message: "rejected", subset: 1, class: 4, code: 11 });
		await expect(pending).rejects.toBeInstanceOf(LibGit2Error);
		dispatchRemoteProgress(pushProgress(42));

		expect(onProgress).not.toHaveBeenCalled();
	});
});

type Posted = { command: string; args: any; callbackId: number };

/** Answers every call the way the wasm worker does; `fail` picks the calls that end in an error. */
const installWorker = (
	fail: (call: Posted) => boolean = () => false,
	failure = { name: "Other", message: "Bad file descriptor (os error 8)" },
) => {
	const calls: Posted[] = [];
	(window as any).wasm = {
		postMessage: (call: Posted) => {
			calls.push(call);
			const ok = !fail(call);
			const res = ok ? undefined : failure;
			queueMicrotask(() =>
				onRustWasmCallback({ data: { type: "call", callbackId: call.callbackId, ok, res } } as MessageEvent),
			);
		},
	};
	return calls;
};

const scope = { kind: "disk", root: "/mnt/default" };

const rejectionOf = async <E = IoError>(call: Promise<unknown>): Promise<E> => {
	try {
		await call;
	} catch (error) {
		return error as E;
	}
	throw new Error("the call did not fail");
};

describe("callWasm", () => {
	afterEach(() => {
		delete (window as any).wasm;
	});

	test("a write that ran out of browser storage tells the user so, with the worker's error as the cause", async () => {
		installWorker(() => true, { name: "StorageFull", message: "No space left on device (os error 51)" });

		const error = await rejectionOf<DefaultError>(
			callWasm("fs.write_file", { scope, path: "editor/clip.mp4", content: Buffer.alloc(16) }),
		);

		expect(error).toBeInstanceOf(DefaultError);
		expect(error.title).toBe(t("app.error.browser-storage-full.title"));
		expect(error.message).toBe(t("app.error.browser-storage-full.desc"));
		expect(error.cause).toBeInstanceOf(IoError);
		expect(error.cause.message).toContain("No space left on device");
	});
});
