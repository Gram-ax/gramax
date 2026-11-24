import type ApiResponse from "@core/Api/ApiResponse";
import { apiUtils } from "@core/Api/apiUtils";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import catalogSubject from "./catalogSubject";
import { OperationCancelled, type OperationEvent, type OperationHandle, type OperationState } from "./Operation";
import OperationRegistry from "./OperationRegistry";

type Progress = { step: number };

const deferred = <T = void>() => {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const next = async (events: AsyncGenerator<OperationEvent, void, void>): Promise<OperationEvent> => {
	const item = await events.next();
	if (item.done === true) throw new Error("The watch ended");
	return item.value;
};

const nextUpdate = async (events: AsyncGenerator<OperationEvent, void, void>): Promise<OperationState> => {
	const event = await next(events);
	if (event.type !== "update") throw new Error(`Expected an update, got ${event.type}`);
	return event.operation;
};

const subject = catalogSubject("/workspace", "docs");
const publish = { kind: "publish", subject } as const;
const clone = { kind: "clone", subject } as const;

describe("OperationRegistry", () => {
	let registry: OperationRegistry;

	beforeEach(() => {
		registry = new OperationRegistry();
	});

	describe("an attached operation", () => {
		test("gives the caller the result of the work and leaves nothing behind", async () => {
			const result = await registry.run(publish, async () => "pushed");

			expect(result).toBe("pushed");
			expect(registry.find("publish", subject)).toBeNull();
		});

		test("rethrows the failure of the work and leaves nothing behind", async () => {
			const failure = new Error("rejected by remote");

			await expect(registry.run(publish, () => Promise.reject(failure))).rejects.toBe(failure);
			expect(registry.find("publish", subject)).toBeNull();
		});

		test("is visible while the work is going", async () => {
			const gate = deferred();
			const running = registry.run<void, Progress>(publish, async (op) => {
				op.report({ step: 1 });
				await gate.promise;
			});

			expect(registry.find("publish", subject)).toMatchObject({
				kind: "publish",
				subject,
				status: "running",
				progress: { step: 1 },
				cancellable: false,
				error: null,
			});

			gate.resolve();
			await running;
		});
	});

	describe("a detached operation", () => {
		test("returns its state at once and never rejects", async () => {
			const state = registry.start(clone, () => Promise.reject(new Error("no network")));

			expect(state).toMatchObject({ kind: "clone", subject, status: "running" });
			await flush();
		});

		test("is forgotten when it is done", async () => {
			registry.start(clone, async () => undefined);
			await flush();

			expect(registry.find("clone", subject)).toBeNull();
		});

		test("is forgotten when it is cancelled", async () => {
			const { id } = registry.start({ ...clone, cancellable: true }, (op) => {
				return new Promise((_, reject) => op.signal.addEventListener("abort", () => reject(op.signal.reason)));
			});

			registry.cancel(id);
			await flush();

			expect(registry.find("clone", subject)).toBeNull();
		});

		test("keeps its error until a new operation takes its place", async () => {
			const failed = registry.start(clone, () => Promise.reject(new Error("no network")));
			await flush();

			expect(registry.find("clone", subject)).toMatchObject({ id: failed.id, status: "error" });

			const gate = deferred();
			const retried = registry.start(clone, () => gate.promise);

			expect(registry.find("clone", subject)).toMatchObject({ id: retried.id, status: "running" });
			expect(retried.id).not.toBe(failed.id);
			gate.resolve();
			await flush();
		});

		test("keeps its error until it is forgotten", async () => {
			const failed = registry.start(clone, () => Promise.reject(new Error("no network")));
			await flush();

			registry.forget(failed.id);

			expect(registry.find("clone", subject)).toBeNull();
		});

		test("is not forgotten while it is alive", async () => {
			const gate = deferred();
			const { id } = registry.start(clone, () => gate.promise);

			registry.forget(id);

			expect(registry.find("clone", subject)).toMatchObject({ id, status: "running" });
			gate.resolve();
			await flush();
		});

		test("keeps whatever its end was when the descriptor asks to keep the outcome", async () => {
			const cloned = registry.start({ ...clone, keepOutcome: true }, async () => undefined);
			await flush();

			expect(registry.find("clone", subject)).toMatchObject({ id: cloned.id, status: "done" });

			const stopped = registry.start({ ...clone, keepOutcome: true }, () =>
				Promise.reject(new OperationCancelled()),
			);
			await flush();

			expect(registry.find("clone", subject)).toMatchObject({ id: stopped.id, status: "cancelled" });

			registry.forget(stopped.id);

			expect(registry.find("clone", subject)).toBeNull();
		});

		test("starts in the status its work sets before the first pause", () => {
			const state = registry.start(clone, async (op) => {
				op.setStatus("queued");
				await deferred().promise;
			});

			expect(state.status).toBe("queued");
		});
	});

	describe("the key of an operation", () => {
		test("keeps two operations with different keys apart", async () => {
			const gate = deferred();
			const other = catalogSubject("/workspace", "api");
			void registry.run<void, Progress>(publish, async (op) => {
				op.report({ step: 1 });
				await gate.promise;
			});
			void registry.run<void, Progress>({ kind: "publish", subject: other }, async (op) => {
				op.report({ step: 7 });
				await gate.promise;
			});
			registry.start<Progress>(clone, async (op) => {
				op.report({ step: 9 });
				await gate.promise;
			});

			expect(registry.find("publish", subject)).toMatchObject({ progress: { step: 1 } });
			expect(registry.find("publish", other)).toMatchObject({ progress: { step: 7 } });
			expect(registry.find("clone", subject)).toMatchObject({ progress: { step: 9 } });

			gate.resolve();
			await flush();
		});

		test("allows one live operation: a second start throws", async () => {
			const gate = deferred();
			registry.start(clone, () => gate.promise);

			expect(() => registry.start(clone, async () => undefined)).toThrow();
			await expect(registry.run(clone, async () => undefined)).rejects.toThrow();

			gate.resolve();
			await flush();
		});

		test("separates catalogs with the same name in different workspaces", () => {
			expect(catalogSubject("/a", "docs")).not.toBe(catalogSubject("/b", "docs"));
			expect(catalogSubject("/a/b", "c")).not.toBe(catalogSubject("/a", "b/c"));
		});
	});

	describe("the handle", () => {
		test("raises seq with every change", async () => {
			const gate = deferred();
			let handle!: OperationHandle<Progress>;
			const started = registry.start<Progress>(clone, (op) => {
				handle = op;
				return gate.promise;
			});

			handle.report({ step: 1 });
			const afterReport = registry.find("clone", subject);
			handle.setStatus("queued");
			const afterStatus = registry.find("clone", subject);
			handle.setCancellable(true);
			const afterCancellable = registry.find("clone", subject);

			expect(afterReport.seq).toBeGreaterThan(started.seq);
			expect(afterStatus.seq).toBeGreaterThan(afterReport.seq);
			expect(afterCancellable.seq).toBeGreaterThan(afterStatus.seq);
			expect(afterCancellable).toMatchObject({ status: "queued", cancellable: true, progress: { step: 1 } });

			gate.resolve();
			await flush();
		});

		test("ignores a report that arrives after the end", async () => {
			let handle!: OperationHandle<Progress>;
			registry.start<Progress>(clone, (op) => {
				handle = op;
				return Promise.reject(new Error("no network"));
			});
			await flush();
			const settled = registry.find("clone", subject);
			const events = registry.watch();
			await next(events);

			handle.report({ step: 5 });
			handle.setStatus("running");
			handle.setCancellable(true);

			expect(registry.find("clone", subject)).toBe(settled);
			const pending = events.next();
			const winner = await Promise.race([pending.then(() => "event"), flush().then(() => "silence")]);
			expect(winner).toBe("silence");
		});

		test("works when its methods are passed around as plain functions", async () => {
			const gate = deferred();
			void registry.run<void, Progress>(publish, async ({ report }) => {
				report({ step: 3 });
				await gate.promise;
			});

			expect(registry.find("publish", subject)).toMatchObject({ progress: { step: 3 } });
			gate.resolve();
			await flush();
		});
	});

	describe("cancel", () => {
		test("aborts the signal of a cancellable operation, which then ends as cancelled", async () => {
			const settled = jest.fn();
			registry.onSettled("clone", subject, settled);
			let signal!: AbortSignal;
			const { id } = registry.start({ ...clone, cancellable: true }, (op) => {
				signal = op.signal;
				return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
			});

			expect(registry.cancel(id)).toBe(true);
			expect(signal.aborted).toBe(true);
			await flush();

			expect(settled).toHaveBeenCalledWith(expect.objectContaining({ id, status: "cancelled", error: null }));
		});

		test("ends an attached operation as cancelled and still rethrows", async () => {
			const settled = jest.fn();
			registry.onSettled("publish", subject, settled);
			const running = registry.run({ ...publish, cancellable: true }, (op) => {
				return new Promise((_, reject) => op.signal.addEventListener("abort", () => reject(op.signal.reason)));
			});
			const { id } = registry.find("publish", subject);

			registry.cancel(id);

			await expect(running).rejects.toMatchObject({ name: "AbortError" });
			expect(settled).toHaveBeenCalledWith(expect.objectContaining({ status: "cancelled" }));
		});

		test("ends as cancelled when the work throws OperationCancelled, with no cancel behind it", async () => {
			const settled = jest.fn();
			registry.onSettled("clone", subject, settled);
			const { id } = registry.start(clone, () => Promise.reject(new OperationCancelled()));
			await flush();

			expect(settled).toHaveBeenCalledWith(expect.objectContaining({ id, status: "cancelled", error: null }));
			expect(registry.find("clone", subject)).toBeNull();
		});

		test("ends an attached operation as cancelled on OperationCancelled and still rethrows", async () => {
			const settled = jest.fn();
			registry.onSettled("publish", subject, settled);
			const stopped = new OperationCancelled();

			await expect(registry.run(publish, () => Promise.reject(stopped))).rejects.toBe(stopped);
			expect(settled).toHaveBeenCalledWith(expect.objectContaining({ status: "cancelled", error: null }));
		});

		test("leaves an operation that is not cancellable alone", async () => {
			const gate = deferred();
			let signal!: AbortSignal;
			const { id } = registry.start(clone, (op) => {
				signal = op.signal;
				return gate.promise;
			});

			expect(registry.cancel(id)).toBe(false);
			expect(signal.aborted).toBe(false);

			gate.resolve();
			await flush();
		});

		test("answers false for an unknown id", () => {
			expect(registry.cancel("unknown")).toBe(false);
		});

		test("does not turn a finished work into a cancelled one", async () => {
			const settled = jest.fn();
			registry.onSettled("clone", subject, settled);
			const gate = deferred();
			const { id } = registry.start({ ...clone, cancellable: true }, () => gate.promise);

			registry.cancel(id);
			gate.resolve();
			await flush();

			expect(settled).toHaveBeenCalledWith(expect.objectContaining({ status: "done" }));
		});
	});

	describe("onSettled", () => {
		test("fires once, with the final state", async () => {
			const settled = jest.fn();
			registry.onSettled("clone", subject, settled);

			registry.start(clone, async () => undefined);
			await flush();
			registry.start(clone, async () => undefined);
			await flush();

			expect(settled).toHaveBeenCalledTimes(1);
			expect(settled).toHaveBeenCalledWith(expect.objectContaining({ kind: "clone", subject, status: "done" }));
		});

		test("stays silent for another key and after unsubscribing", async () => {
			const otherKey = jest.fn();
			const unsubscribed = jest.fn();
			registry.onSettled("publish", subject, otherKey);
			const unsubscribe = registry.onSettled("clone", subject, unsubscribed);
			unsubscribe();

			registry.start(clone, async () => undefined);
			await flush();

			expect(otherKey).not.toHaveBeenCalled();
			expect(unsubscribed).not.toHaveBeenCalled();
		});

		test("does not let a failing listener change the outcome of the operation", async () => {
			const second = jest.fn();
			registry.onSettled("publish", subject, () => {
				throw new Error("listener failed");
			});
			registry.onSettled("publish", subject, second);

			await expect(registry.run(publish, async () => "pushed")).resolves.toBe("pushed");
			expect(second).toHaveBeenCalledTimes(1);
			expect(registry.find("publish", subject)).toBeNull();
		});
	});

	describe("the error of an operation", () => {
		const sentByCommand = (error: DefaultError) => {
			let body: unknown;
			const response = {
				setHeader: () => undefined,
				send: (value: unknown) => {
					body = value;
				},
			} as unknown as ApiResponse;
			apiUtils.sendError(response, error);
			return body;
		};

		test("has the shape a failed command answers with", async () => {
			const error = new DefaultError(
				"Clone failed",
				new Error("connection reset"),
				{ errorCode: "clone-error", repUrl: "https://git.example/docs" },
				true,
				"Could not clone",
				"cloud-off",
			);

			registry.start(clone, () => Promise.reject(error));
			await flush();

			expect(registry.find("clone", subject).error).toEqual(sentByCommand(error));
		});

		test("wraps an unexpected failure the way a command does", async () => {
			registry.start(clone, () => Promise.reject(new TypeError("undefined is not a function")));
			await flush();

			expect(registry.find("clone", subject).error).toMatchObject({
				message: "undefined is not a function",
				cause: { name: "TypeError", message: "undefined is not a function" },
				props: { errorCode: ErrorCode.CommandFailed },
				type: "Default",
			});
		});

		test("survives the trip through JSON", async () => {
			registry.start(clone, () => Promise.reject(new DefaultError("Clone failed", new Error("reset"))));
			await flush();
			const { error } = registry.find("clone", subject);

			expect(JSON.parse(JSON.stringify(error))).toMatchObject({
				message: "Clone failed",
				cause: { message: "reset" },
				props: { errorCode: "default" },
			});
		});
	});

	describe("watch", () => {
		test("gives a late subscriber a snapshot of every operation first", async () => {
			const gate = deferred();
			void registry.run<void, Progress>(publish, async (op) => {
				op.report({ step: 4 });
				await gate.promise;
			});
			registry.start({ kind: "recover", subject }, () => Promise.reject(new Error("broken")));
			await flush();

			const event = await next(registry.watch());

			expect(event).toEqual({
				type: "snapshot",
				operations: [
					expect.objectContaining({ kind: "publish", status: "running", progress: { step: 4 } }),
					expect.objectContaining({ kind: "recover", status: "error" }),
				],
			});
			gate.resolve();
			await flush();
		});

		test("gives an empty snapshot when nothing is going", async () => {
			expect(await next(registry.watch())).toEqual({ type: "snapshot", operations: [] });
		});

		test("collapses what an idle subscriber missed into the latest state", async () => {
			const gate = deferred();
			const events = registry.watch();
			await next(events);

			let handle!: OperationHandle<Progress>;
			registry.start<Progress>(clone, (op) => {
				handle = op;
				return gate.promise;
			});
			handle.report({ step: 1 });
			handle.report({ step: 2 });
			handle.report({ step: 3 });

			expect(await nextUpdate(events)).toMatchObject({ status: "running", progress: { step: 3 } });

			handle.report({ step: 4 });
			expect(await nextUpdate(events)).toMatchObject({ progress: { step: 4 } });

			gate.resolve();
			await flush();
		});

		test("never loses the final update, whatever was collapsed before it", async () => {
			const events = registry.watch();
			await next(events);

			await registry.run<void, Progress>(publish, async (op) => {
				op.report({ step: 1 });
				op.report({ step: 2 });
			});
			const gate = deferred();
			const retried = registry.run<void, Progress>(publish, async (op) => {
				op.report({ step: 8 });
				await gate.promise;
			});

			const first = await nextUpdate(events);
			const second = await nextUpdate(events);

			expect(first).toMatchObject({ status: "done", progress: { step: 2 } });
			expect(second).toMatchObject({ status: "running", progress: { step: 8 } });
			expect(second.id).not.toBe(first.id);

			gate.resolve();
			await retried;
		});

		test("delivers the final update before the operation leaves the snapshot", async () => {
			const events = registry.watch();
			await next(events);

			await registry.run(publish, async () => undefined);

			expect(await next(events)).toMatchObject({ type: "update", operation: { status: "done" } });
			expect(await next(events)).toEqual({ type: "snapshot", operations: [] });
		});

		test("tells subscribers that a kept error was forgotten", async () => {
			const failed = registry.start(clone, () => Promise.reject(new Error("no network")));
			await flush();
			const events = registry.watch();
			expect(await next(events)).toMatchObject({ operations: [{ id: failed.id }] });

			registry.forget(failed.id);

			expect(await next(events)).toEqual({ type: "snapshot", operations: [] });
		});

		test("serves every subscriber on its own", async () => {
			const gate = deferred();
			const idle = registry.watch();
			const eager = registry.watch();
			await next(idle);
			await next(eager);

			let handle!: OperationHandle<Progress>;
			registry.start<Progress>(clone, (op) => {
				handle = op;
				return gate.promise;
			});
			expect(await nextUpdate(eager)).toMatchObject({ progress: null });
			handle.report({ step: 1 });
			expect(await nextUpdate(eager)).toMatchObject({ progress: { step: 1 } });
			handle.report({ step: 2 });

			expect(await nextUpdate(idle)).toMatchObject({ progress: { step: 2 } });
			expect(await nextUpdate(eager)).toMatchObject({ progress: { step: 2 } });

			gate.resolve();
			await flush();
		});

		test("does not make the work wait for a subscriber that never reads", async () => {
			const events = registry.watch();
			await next(events);

			const result = await registry.run<string, Progress>(publish, async (op) => {
				for (let step = 0; step < 1000; step++) op.report({ step });
				return "pushed";
			});

			expect(result).toBe("pushed");
			expect(await nextUpdate(events)).toMatchObject({ status: "done", progress: { step: 999 } });
		});

		test("ends when its signal is aborted, even while it waits for an event", async () => {
			const controller = new AbortController();
			const events = registry.watch(controller.signal);
			await next(events);
			const waiting = events.next();

			controller.abort();

			expect(await waiting).toEqual({ done: true, value: undefined });
		});

		test("yields nothing for a signal that is already aborted", async () => {
			const controller = new AbortController();
			controller.abort();

			expect(await registry.watch(controller.signal).next()).toEqual({ done: true, value: undefined });
		});

		test("stops collecting events for a subscriber that left", async () => {
			const controller = new AbortController();
			const events = registry.watch(controller.signal);
			await next(events);
			controller.abort();
			await events.next();

			await registry.run(publish, async () => undefined);

			expect(await events.next()).toEqual({ done: true, value: undefined });
		});
	});
});
