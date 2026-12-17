import { traced } from ".";
import { Level } from "./span";

const spans: Record<
	string,
	{ recordException: jest.Mock; setStatus: jest.Mock; end: jest.Mock; setAttribute: jest.Mock }
> = {};

const tracerApi = {
	startActiveSpan: (name: string, _options: unknown, fn: (span: unknown) => unknown) => {
		spans[name] = { end: jest.fn(), recordException: jest.fn(), setAttribute: jest.fn(), setStatus: jest.fn() };
		return fn(spans[name]);
	},
};

describe("an error rising through nested operations", () => {
	beforeAll(() => {
		(globalThis as never as { otel: unknown }).otel = { logLevel: Level.Full, registered: true, tracerApi };
	});
	afterAll(() => {
		delete (globalThis as never as { otel?: unknown }).otel;
	});

	const fail = (error: Error) =>
		traced("outer", () =>
			traced("inner", () => {
				throw error;
			}),
		);

	test("carries its stack on the span it started in, and only there", () => {
		const error = new Error("boom");

		expect(() => fail(error)).toThrow(error);

		expect(spans.inner.recordException).toHaveBeenCalledWith(error);
		expect(spans.outer.recordException).not.toHaveBeenCalled();
	});

	test("still marks every operation on its way as failed with the message", () => {
		expect(() => fail(new Error("boom"))).toThrow();

		expect(spans.inner.setStatus).toHaveBeenCalledWith(expect.objectContaining({ message: "boom" }));
		expect(spans.outer.setStatus).toHaveBeenCalledWith(expect.objectContaining({ message: "boom" }));
	});

	test("two failures with the same text are two records", () => {
		expect(() => fail(new Error("boom"))).toThrow();
		const first = spans.inner;
		expect(() => fail(new Error("boom"))).toThrow();

		expect(first.recordException).toHaveBeenCalledTimes(1);
		expect(spans.inner.recordException).toHaveBeenCalledTimes(1);
	});

	test("the same goes for an async failure", async () => {
		const error = new Error("boom");

		await expect(
			traced("outer", () =>
				traced("inner", async () => {
					throw error;
				}),
			),
		).rejects.toThrow(error);

		expect(spans.inner.recordException).toHaveBeenCalledTimes(1);
		expect(spans.outer.recordException).not.toHaveBeenCalled();
	});

	test("something thrown that is not an Error does not break the failure", () => {
		expect(() =>
			traced("outer", () =>
				traced("inner", () => {
					throw "lfs-pointer";
				}),
			),
		).toThrow("lfs-pointer");

		expect(spans.inner.recordException).toHaveBeenCalledWith("lfs-pointer");
	});
});
