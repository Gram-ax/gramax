import {
	BootTracker,
	type BootTrackerReport,
	classifyBootFailure,
	moduleBody,
	prepareBrowserStorage,
	toBootErrorInfo,
	toWorkerErrorInfo,
} from "../boot";

describe("classifyBootFailure", () => {
	test("a RangeError is memory, whatever the stage", () => {
		const error = { name: "RangeError", message: "WebAssembly.Memory(): could not allocate memory" };
		expect(classifyBootFailure({ stage: "download", stalled: false, incomplete: true, error })).toBe("memory");
		expect(classifyBootFailure({ stage: "threads", stalled: false, incomplete: false, error })).toBe("memory");
	});

	test("an interrupted download is network", () => {
		const error = { name: "TypeError", message: "Load failed" };
		expect(classifyBootFailure({ stage: "download", stalled: false, incomplete: true, error })).toBe("network");
	});

	test("a download that stopped getting bytes is network, not stalled", () => {
		expect(classifyBootFailure({ stage: "download", stalled: true, incomplete: true })).toBe("network");
	});

	test("storage that never reported mounted is stalled", () => {
		expect(classifyBootFailure({ stage: "storage", stalled: true, incomplete: false })).toBe("stalled");
	});

	test("storage that failed outright is storage", () => {
		const error = { name: "RuntimeError", message: "Aborted(Assertion failed)" };
		expect(classifyBootFailure({ stage: "storage", stalled: false, incomplete: false, error })).toBe("storage");
	});

	test("a module that arrived cut short is network, even if compilation is what failed", () => {
		const error = { name: "CompileError", message: "section extends past end of the module" };
		expect(classifyBootFailure({ stage: "compile", stalled: false, incomplete: true, error })).toBe("network");
	});

	test("a server that answered with an error is unknown, not network, at any stage", () => {
		const error = { name: "HttpError", message: "wasm download failed: HTTP 503" };
		expect(classifyBootFailure({ stage: "download", stalled: false, incomplete: true, error })).toBe("unknown");
	});

	test("anything else is unknown", () => {
		const error = { name: "RuntimeError", message: "unreachable" };
		expect(classifyBootFailure({ stage: "threads", stalled: false, incomplete: false, error })).toBe("unknown");
	});
});

describe("moduleBody", () => {
	const response = (init: { ok?: boolean; status?: number; body?: unknown; contentType?: string }) =>
		({
			ok: init.ok ?? true,
			status: init.status ?? 200,
			body: "body" in init ? init.body : {},
			headers: new Headers(init.contentType ? { "content-type": init.contentType } : {}),
		}) as unknown as Response;

	const thrown = (res: Response) => {
		try {
			moduleBody(res);
		} catch (error) {
			return error as Error;
		}
	};

	test("hands over the body of a good response", () => {
		const body = {};
		expect(moduleBody(response({ body, contentType: "application/wasm" }))).toBe(body);
	});

	test("an error status throws an HttpError that carries the status", () => {
		const error = thrown(response({ ok: false, status: 503 }));
		expect(error?.name).toBe("HttpError");
		expect(error?.message).toBe("wasm download failed: HTTP 503");
	});

	test("the fallback page served in place of the module throws an HttpError too", () => {
		const error = thrown(response({ contentType: "text/html; charset=utf-8" }));
		expect(error?.name).toBe("HttpError");
		expect(error?.message).toContain("text/html");
	});

	test("a host that sends the module as octet-stream is not turned away", () => {
		expect(thrown(response({ contentType: "application/octet-stream" }))).toBeUndefined();
	});

	test("a response without a body throws an HttpError", () => {
		expect(thrown(response({ body: null }))?.name).toBe("HttpError");
	});

	test("the failure keeps its name on the way to the page and is classified unknown", () => {
		const info = toBootErrorInfo(thrown(response({ ok: false, status: 404 })));
		expect(info.name).toBe("HttpError");
		expect(classifyBootFailure({ stage: "download", stalled: false, incomplete: true, error: info })).toBe(
			"unknown",
		);
	});
});

describe("toWorkerErrorInfo", () => {
	test("reads the name from the head of the message when the event has no error", () => {
		expect(toWorkerErrorInfo({ message: "Uncaught RangeError: Out of memory", error: null })).toEqual({
			name: "RangeError",
			message: "Uncaught RangeError: Out of memory",
			stack: undefined,
		});
	});

	test("reads the name without the Uncaught prefix as well", () => {
		expect(toWorkerErrorInfo({ message: "RangeError: Out of memory", error: null }).name).toBe("RangeError");
	});

	test("prefers the name of the error the event carries", () => {
		const error = new RangeError("Out of memory");
		expect(toWorkerErrorInfo({ message: "something else", error })).toMatchObject({
			name: "RangeError",
			stack: error.stack,
		});
	});

	test("is a WorkerError when the message names no error", () => {
		expect(toWorkerErrorInfo({ message: "Script error.", error: null }).name).toBe("WorkerError");
		expect(toWorkerErrorInfo({ message: "", error: null })).toMatchObject({
			name: "WorkerError",
			message: "worker failed to load",
		});
	});

	test("does not mistake the middle of a message for its name", () => {
		expect(toWorkerErrorInfo({ message: "failed with RangeError somewhere", error: null }).name).toBe(
			"WorkerError",
		);
	});
});

describe("BootTracker", () => {
	const STALL_MS = 30_000;
	let now = 0;
	const clock = () => now;
	const advance = (ms: number) => {
		now += ms;
		jest.advanceTimersByTime(ms);
	};

	let failures: BootTrackerReport[];
	let tracker: BootTracker;

	beforeEach(() => {
		jest.useFakeTimers();
		now = 0;
		failures = [];
		tracker = new BootTracker((report) => failures.push(report), STALL_MS, 1000, clock);
	});

	afterEach(() => jest.useRealTimers());

	test("waits for a slow download as long as bytes keep coming", () => {
		for (let loaded = 1; loaded <= 10; loaded++) {
			advance(STALL_MS - 1000);
			tracker.handle({ event: "download-progress", loaded });
		}
		expect(failures).toHaveLength(0);
	});

	test("fails as network when the bytes stop", () => {
		tracker.handle({ event: "download-progress", loaded: 100 });
		advance(STALL_MS + 1000);

		expect(failures).toHaveLength(1);
		expect(failures[0]).toMatchObject({
			reason: "network",
			stage: "download",
			stalledAfterMs: STALL_MS,
			downloaded: 100,
			downloadTotal: 1000,
		});
	});

	test("fails as stalled when storage is never mounted", () => {
		tracker.handle({ event: "download-progress", loaded: 1000 });
		tracker.handle({ event: "downloaded" });
		tracker.handle({ event: "instantiated" });
		tracker.handle({ event: "started" });
		advance(STALL_MS + 1000);

		expect(failures).toHaveLength(1);
		expect(failures[0]).toMatchObject({ reason: "stalled", stage: "storage" });
	});

	test("reports the worker's error with its output, once", () => {
		tracker.handle({ event: "download-progress", loaded: 1000 });
		tracker.handle({ event: "downloaded" });
		const error = { name: "RangeError", message: "Out of memory" };
		tracker.handle({ event: "failed", error, output: ["Aborted(OOM)"] });
		advance(STALL_MS + 1000);

		expect(failures).toHaveLength(1);
		expect(failures[0]).toMatchObject({ reason: "memory", stage: "compile", error, output: ["Aborted(OOM)"] });
		expect(failures[0].stalledAfterMs).toBeUndefined();
	});

	test("an out-of-memory pthread start, which only the worker's error event reports, is memory", () => {
		tracker.handle({ event: "download-progress", loaded: 1000 });
		tracker.handle({ event: "downloaded" });
		tracker.handle({ event: "instantiated" });
		tracker.fail(toWorkerErrorInfo({ message: "Uncaught RangeError: Out of memory", error: null }));

		expect(failures).toHaveLength(1);
		expect(failures[0]).toMatchObject({ reason: "memory", stage: "threads" });
	});

	test("an error status on the download is unknown, so it is not retried as an interrupted download", () => {
		const error = { name: "HttpError", message: "wasm download failed: HTTP 404" };
		tracker.handle({ event: "failed", error, output: [] });

		expect(failures[0]).toMatchObject({ reason: "unknown", stage: "download", downloaded: 0, error });
	});

	test("fails as network when the module arrived cut short", () => {
		tracker.handle({ event: "download-progress", loaded: 400 });
		tracker.handle({ event: "downloaded" });
		tracker.handle({ event: "failed", error: { name: "CompileError", message: "unexpected end" }, output: [] });

		expect(failures[0]).toMatchObject({
			reason: "network",
			stage: "compile",
			downloaded: 400,
			downloadTotal: 1000,
		});
	});

	test("measures each stage and stops watching once ready", () => {
		advance(1000);
		tracker.handle({ event: "downloaded" });
		advance(200);
		tracker.handle({ event: "instantiated" });
		advance(300);
		tracker.handle({ event: "started" });
		advance(400);
		tracker.handle({ event: "mounted" });
		advance(50);

		expect(tracker.complete()).toEqual({ download: 1000, compile: 200, threads: 300, storage: 400, ready: 50 });
		advance(STALL_MS * 2);
		expect(failures).toHaveLength(0);
	});
});

describe("browser storage preflight", () => {
	const pageWith = (storage: object, readLocalStorage = () => ({ key: () => null })) =>
		({
			navigator: { storage },
			get localStorage() {
				return readLocalStorage();
			},
		}) as unknown as Pick<Window, "navigator" | "localStorage">;

	test("fails before opening OPFS when site data is blocked", async () => {
		const blocked = new DOMException("The operation is insecure.", "SecurityError");
		const getDirectory = jest.fn();
		const page = pageWith({ getDirectory }, () => {
			throw blocked;
		});

		await expect(prepareBrowserStorage(page, jest.fn())).rejects.toBe(blocked);
		expect(getDirectory).not.toHaveBeenCalled();
	});

	test("fails with the original error when OPFS is unavailable", async () => {
		const unavailable = new DOMException("Unable to read the storage directory", "UnknownError");
		const getDirectory = jest.fn().mockRejectedValue(unavailable);
		const persisted = jest.fn();

		await expect(prepareBrowserStorage(pageWith({ getDirectory, persisted }), jest.fn())).rejects.toBe(unavailable);
		expect(persisted).not.toHaveBeenCalled();
	});

	test.each(["persisted", "persist"] as const)("boots with working storage when %s fails", async (method) => {
		const denied = new DOMException("Persistence is not granted", "NotAllowedError");
		const storage = { getDirectory: jest.fn(), persisted: jest.fn().mockResolvedValue(false), persist: jest.fn() };
		storage[method].mockRejectedValue(denied);
		const onPersistenceError = jest.fn();

		await expect(prepareBrowserStorage(pageWith(storage), onPersistenceError)).resolves.toBeUndefined();
		expect(storage.getDirectory).toHaveBeenCalledTimes(1);
		expect(onPersistenceError).toHaveBeenCalledWith(denied);
	});
});
