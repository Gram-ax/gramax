import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import catalogSubject from "./catalogSubject";
import { OperationCancelled, type OperationHandle, type OperationState } from "./Operation";
import OperationMirror, { type MirrorChannel } from "./OperationMirror";
import OperationRegistry from "./OperationRegistry";

type Progress = { step: number };
type Listener = (event: MessageEvent<OperationState>) => void;

const SILENCE_MS = 3000;
const subject = catalogSubject("/workspace", "docs");
const clone = { kind: "clone", subject, keepOutcome: true } as const;

/** Two ends of one `BroadcastChannel`: what one posts, only the other hears, as a copy. */
const makeChannel = () => {
	const listeners: Listener[][] = [[], []];
	const end = (own: number): MirrorChannel & { posted: OperationState[] } => {
		const posted: OperationState[] = [];
		return {
			posted,
			postMessage: (message: OperationState) => {
				posted.push(message);
				const data = structuredClone(message);
				for (const listener of listeners[1 - own]) listener({ data } as MessageEvent<OperationState>);
			},
			addEventListener: (_: string, listener: Listener) => listeners[own].push(listener),
		} as MirrorChannel & { posted: OperationState[] };
	};
	return [end(0), end(1)];
};

const deferred = () => {
	let resolve!: () => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<void>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

const flush = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe("OperationMirror", () => {
	let stop: AbortController;
	let here: { registry: OperationRegistry; mirror: OperationMirror; channel: ReturnType<typeof makeChannel>[0] };
	let there: typeof here;
	const silence = { ms: SILENCE_MS, error: () => new DefaultError("the other window fell silent") };

	const startThere = () => {
		const gate = deferred();
		let handle!: OperationHandle<Progress>;
		const state = there.registry.start<Progress>(clone, (operation) => {
			handle = operation;
			return gate.promise;
		});
		return { gate, handle, state };
	};

	const followed = () => here.registry.find("clone", subject);

	beforeEach(() => {
		jest.useFakeTimers();
		stop = new AbortController();
		const [first, second] = makeChannel();
		const window = (channel: typeof first) => {
			const registry = new OperationRegistry();
			const mirror = new OperationMirror(registry, channel, ["clone", "recover"]);
			mirror.start(stop.signal);
			return { registry, mirror, channel };
		};
		here = window(first);
		there = window(second);
	});

	afterEach(() => {
		stop.abort();
		jest.useRealTimers();
	});

	test("an operation followed here is queued and cannot be cancelled until the other window speaks", () => {
		here.mirror.follow(clone, silence);

		expect(followed()).toMatchObject({ status: "queued", progress: null, cancellable: false });
		expect(here.registry.cancel(followed().id)).toBe(false);
	});

	test("it takes the status and the progress the other window reports", async () => {
		here.mirror.follow(clone, silence);
		const { handle, gate } = startThere();
		await flush();

		expect(followed()).toMatchObject({ status: "running", progress: null });

		handle.setCancellable(true);
		handle.report({ step: 2 });
		await flush();

		expect(followed()).toMatchObject({ status: "running", progress: { step: 2 }, cancellable: false });
		gate.resolve();
		await flush();
	});

	test("it is done once the operation is done there", async () => {
		here.mirror.follow(clone, silence);
		there.registry.start(clone, async () => undefined);
		await flush();

		expect(followed()).toMatchObject({ status: "done", error: null });
	});

	test("it ends as cancelled when the operation was cancelled there", async () => {
		here.mirror.follow(clone, silence);
		const { id } = there.registry.start({ ...clone, cancellable: true }, (operation) => {
			return new Promise((_, reject) => operation.signal.addEventListener("abort", () => reject(new Error())));
		});

		there.registry.cancel(id);
		await flush();

		expect(followed()).toMatchObject({ status: "cancelled", error: null });
	});

	test("it fails with the error the other window serialized", async () => {
		here.mirror.follow(clone, silence);
		const failure = new GitError(
			GitErrorCode.CloneError,
			new Error("no network"),
			{ repositoryPath: "docs" },
			"clone",
		);
		there.registry.start(clone, () => Promise.reject(failure));
		await flush();

		expect(followed().error).toEqual(there.registry.find("clone", subject).error);
		expect(followed().error).toMatchObject({ type: failure.type, props: { errorCode: GitErrorCode.CloneError } });
	});

	test.each(["error", "cancelled"] as const)("it waits for cleanup before reporting %s", async (status) => {
		const cleanup = deferred();
		const onFailure = jest.fn(() => cleanup.promise);
		here.mirror.follow(clone, silence, onFailure);
		const { gate } = startThere();
		await flush();
		const settled = jest.fn();
		here.registry.onSettled("clone", subject, settled);
		gate.reject(status === "cancelled" ? new OperationCancelled() : new Error("remote clone failed"));
		try {
			await flush();
			expect(onFailure).toHaveBeenCalledWith(status);
			expect(followed()).toMatchObject({ status: "running" });
			expect(settled).not.toHaveBeenCalled();
			jest.advanceTimersByTime(SILENCE_MS * 2);
			await flush();
			expect(onFailure).toHaveBeenCalledTimes(1);
		} finally {
			cleanup.resolve();
			await flush();
		}
		expect(followed()).toMatchObject({ status });
		expect(settled).toHaveBeenCalledTimes(1);
		expect(here.channel.posted).toEqual([]);
	});

	test("a cleanup failure settles the operation and stops listening to the other window", async () => {
		const onFailure = jest.fn(() => Promise.reject(new Error("cannot remove clone folder")));
		here.mirror.follow(clone, silence, onFailure);
		jest.advanceTimersByTime(SILENCE_MS);
		await flush();
		expect(followed()).toMatchObject({ status: "error", error: { message: "cannot remove clone folder" } });
		startThere();
		await flush();
		expect(onFailure).toHaveBeenCalledTimes(1);
		expect(followed()).toMatchObject({ status: "error" });
	});

	test("it fails once the other window said nothing between two checks", async () => {
		here.mirror.follow(clone, silence);
		const { handle } = startThere();
		await flush();

		jest.advanceTimersByTime(SILENCE_MS);
		handle.report({ step: 1 });
		await flush();
		jest.advanceTimersByTime(SILENCE_MS);
		await flush();

		expect(followed()).toMatchObject({ status: "running", progress: { step: 1 } });

		jest.advanceTimersByTime(SILENCE_MS);
		await flush();

		expect(followed()).toMatchObject({ status: "error", error: { message: "the other window fell silent" } });
	});

	test("it fails when the other window never speaks", async () => {
		here.mirror.follow(clone, silence);

		jest.advanceTimersByTime(SILENCE_MS);
		await flush();

		expect(followed()).toMatchObject({ status: "error", error: { message: "the other window fell silent" } });
	});

	test("an operation that ended is not woken by what the other window says later", async () => {
		here.mirror.follow(clone, silence);
		jest.advanceTimersByTime(SILENCE_MS);
		await flush();
		const { id } = followed();

		startThere();
		await flush();

		expect(followed()).toMatchObject({ id, status: "error" });
	});

	test("what is followed here is not sent back to the channel", async () => {
		here.mirror.follow(clone, silence);
		const { handle, gate } = startThere();
		handle.report({ step: 1 });
		gate.resolve();
		await flush();

		expect(followed()).toMatchObject({ status: "done" });
		expect(here.channel.posted).toEqual([]);
	});

	test("an operation of another window that nobody follows here is not shown", async () => {
		startThere();
		await flush();

		expect(there.channel.posted).toHaveLength(1);
		expect(followed()).toBeNull();
	});

	test("only the mirrored kinds go out to the channel", async () => {
		await there.registry.run({ kind: "publish", subject }, async () => undefined);
		await flush();

		expect(there.channel.posted).toEqual([]);
	});
});
