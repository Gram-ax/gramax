import { SpanStatusCode } from "@opentelemetry/api";
import type * as sdk from "@opentelemetry/sdk-trace-base";
import { Level, SpanAttribute, SpanState } from "../span";
import BufferedSpanProcessor from "./buffered";

const span = (name: string, level: Level, code = SpanStatusCode.UNSET) =>
	({
		attributes: { [SpanAttribute.Level]: level },
		duration: [0, 5],
		name,
		status: { code },
	}) as unknown as sdk.ReadableSpan;

const setup = () => {
	const written: sdk.ReadableSpan[] = [];
	const exporter = {
		export: (spans: sdk.ReadableSpan[], done: (result: { code: number }) => void) => {
			written.push(...spans);
			done({ code: 0 });
		},
		shutdown: async () => {},
	};
	return { processor: new BufferedSpanProcessor([exporter]), written };
};

const start = (processor: BufferedSpanProcessor, s: sdk.ReadableSpan) => processor.onStart(s as sdk.Span, {} as never);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("what the log holds when the app dies", () => {
	test("an operation still running is on its way to disk within a fraction of a second", () => {
		const { processor, written } = setup();

		start(processor, span("catalog-load", Level.Important));
		jest.advanceTimersByTime(300);

		expect(written.map((s) => [s.name, s.attributes[SpanAttribute.State]])).toEqual([
			["catalog-load", SpanState.Started],
		]);
	});

	test("a finished child is written without waiting for its parent to finish", () => {
		const { processor, written } = setup();

		start(processor, span("parent", Level.Commands));
		processor.onEnd(span("child", Level.Internal));
		jest.advanceTimersByTime(300);

		expect(written.map((s) => s.name)).toEqual(["parent", "child"]);
	});

	test("a command is on its way to disk before its code runs, without waiting for the timer", () => {
		const { processor, written } = setup();

		start(processor, span("catalog/open", Level.Commands));

		expect(written.map((s) => s.name)).toEqual(["catalog/open"]);
	});

	test("an important operation waits for the timer with the rest of the batch", () => {
		const { processor, written } = setup();

		start(processor, span("catalog-load", Level.Important));

		expect(written).toEqual([]);
	});

	test("the start record leaves the span itself unmarked", () => {
		const { processor, written } = setup();
		const operation = span("catalog/open", Level.Commands);

		start(processor, operation);
		processor.onEnd(operation);
		jest.advanceTimersByTime(300);

		expect(written[0].duration).toEqual([0, 0]);
		expect(operation.attributes[SpanAttribute.State]).toBeUndefined();
		expect(operation.duration).toEqual([0, 5]);
	});

	test("the start record keeps the status the operation had when it started", () => {
		const { processor, written } = setup();
		const operation = span("catalog-load", Level.Important);

		start(processor, operation);
		(operation.status as { code: SpanStatusCode }).code = SpanStatusCode.ERROR;
		processor.onEnd(operation);
		jest.advanceTimersByTime(300);

		expect(written.map((s) => s.status.code)).toEqual([SpanStatusCode.UNSET, SpanStatusCode.ERROR]);
	});

	test("an operation whose start is written has its end written, however often it fails", () => {
		const { processor, written } = setup();

		for (let i = 0; i < 10; i++) {
			const failing = span("catalog/open", Level.Commands, SpanStatusCode.ERROR);
			start(processor, failing);
			processor.onEnd(failing);
		}
		jest.advanceTimersByTime(300);

		const states = written.map((s) => s.attributes[SpanAttribute.State] ?? "finished");
		expect(states.filter((state) => state === "finished")).toHaveLength(10);
	});

	test("a span with no level, as an instrumentation makes one, does not announce its start", () => {
		const { processor, written } = setup();
		const longTask = { ...span("longtask", Level.Commands), attributes: {} } as sdk.ReadableSpan;

		start(processor, longTask);
		jest.advanceTimersByTime(300);

		expect(written).toEqual([]);
	});

	test("forceFlush writes at once", async () => {
		const { processor, written } = setup();

		processor.onEnd(span("last", Level.Commands));
		await processor.forceFlush();

		expect(written).toHaveLength(1);
	});
});

describe("log volume", () => {
	test("a file-level span does not announce its start", () => {
		const { processor, written } = setup();

		start(processor, span("read", Level.Full));
		jest.advanceTimersByTime(300);

		expect(written).toEqual([]);
	});

	test("a file-level span repeating too often is counted, and the next one written carries the count", () => {
		const { processor, written } = setup();

		for (let i = 0; i < 120; i++) processor.onEnd(span("read", Level.Full));
		jest.advanceTimersByTime(1000);
		processor.onEnd(span("read", Level.Full));
		jest.advanceTimersByTime(300);

		expect(written).toHaveLength(51);
		expect(written[50].attributes[SpanAttribute.SkippedBefore]).toBe(70);
	});

	test("commands are never skipped", () => {
		const { processor, written } = setup();

		for (let i = 0; i < 120; i++) processor.onEnd(span("command", Level.Commands));
		jest.advanceTimersByTime(300);

		expect(written).toHaveLength(120);
	});

	test("the same error repeating is counted, a different one is written", () => {
		const { processor, written } = setup();
		const failed = (message: string) => {
			const s = span("fetch", Level.Commands, SpanStatusCode.ERROR);
			(s.status as { message?: string }).message = message;
			return s;
		};

		for (let i = 0; i < 20; i++) processor.onEnd(failed("401 unauthorized\nargs: {}"));
		processor.onEnd(failed("network is down"));
		jest.advanceTimersByTime(60_000);
		processor.onEnd(failed("401 unauthorized\nargs: {}"));
		jest.advanceTimersByTime(300);

		expect(written.map((s) => s.status.message?.split("\n")[0])).toEqual([
			...Array(5).fill("401 unauthorized"),
			"network is down",
			"401 unauthorized",
		]);
		expect(written[6].attributes[SpanAttribute.SkippedBefore]).toBe(15);
	});

	test("a burst leaves one write per batch, not one per span", () => {
		const exportSpy = jest.fn((_spans: sdk.ReadableSpan[], done: (result: { code: number }) => void) =>
			done({ code: 0 }),
		);
		const processor = new BufferedSpanProcessor([{ export: exportSpy, shutdown: async () => {} }]);

		for (let i = 0; i < 100; i++) processor.onEnd(span(`command-${i}`, Level.Commands));
		jest.advanceTimersByTime(300);

		expect(exportSpy).toHaveBeenCalledTimes(1);
	});

	test("errors that never repeat leave no count behind once their minute is over", () => {
		const { processor } = setup();
		const failed = (message: string) => {
			const s = span("fetch", Level.Commands, SpanStatusCode.ERROR);
			(s.status as { message?: string }).message = message;
			return s;
		};

		for (let i = 0; i < 3000; i++) {
			processor.onEnd(failed(`ENOENT /catalog/article-${i}.md`));
			jest.advanceTimersByTime(100);
		}

		expect(Reflect.get(processor, "_rates").size).toBeLessThanOrEqual(1000);
	});

	test("a burst of distinct errors walks the counts at most once per second, not once per error", () => {
		const { processor } = setup();
		const sweep = jest.spyOn(processor as never, "_sweepRates");
		const failed = (message: string) => {
			const s = span("fetch", Level.Commands, SpanStatusCode.ERROR);
			(s.status as { message?: string }).message = message;
			return s;
		};

		for (let i = 0; i < 3000; i++) processor.onEnd(failed(`ENOENT /catalog/article-${i}.md`));

		expect(sweep).toHaveBeenCalledTimes(1);
	});
});
