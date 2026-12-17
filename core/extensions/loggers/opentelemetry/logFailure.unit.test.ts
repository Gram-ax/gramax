import { logError, logWarn } from ".";
import { Level, SpanAttribute } from "./span";

const span = { end: jest.fn(), recordException: jest.fn(), setAttribute: jest.fn(), setStatus: jest.fn() };
const startSpan = jest.fn(() => span);

const enableOtel = (logLevel = Level.Important) => {
	(globalThis as never as { otel: unknown }).otel = { logLevel, registered: true, tracerApi: { startSpan } };
};

describe("a failure handled on the spot", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		enableOtel();
	});
	afterAll(() => {
		delete (globalThis as never as { otel?: unknown }).otel;
	});

	test("becomes one finished record at the quietest level", () => {
		const error = new Error("boom");

		logError("plugin-load-failed", error, { id: "p1" });

		expect(startSpan).toHaveBeenCalledWith("plugin-load-failed", {
			attributes: { id: "p1", [SpanAttribute.Level]: Level.Commands, [SpanAttribute.Severity]: "error" },
		});
		expect(span.recordException).toHaveBeenCalledWith(error);
		expect(span.setStatus).toHaveBeenCalled();
		expect(span.end).toHaveBeenCalledTimes(1);
	});

	test("keeps the cause of the error", () => {
		const cause = new Error("root");

		logError("plugin-load-failed", new Error("boom", { cause }));

		expect(span.recordException).toHaveBeenCalledWith(cause);
	});

	test("a warning is not marked as a failed operation", () => {
		logWarn("cookie-decrypt-failed", new Error("boom"));

		expect(startSpan.mock.calls[0]).toMatchObject(["cookie-decrypt-failed", { attributes: { severity: "warn" } }]);
		expect(span.setStatus).not.toHaveBeenCalled();
	});

	test("something thrown that is not an Error is still recorded", () => {
		logError("open-unknown-file-failed", "lfs-pointer");

		expect(span.setAttribute).toHaveBeenCalledWith("detail", "lfs-pointer");
	});

	test("is written with logging at its quietest", () => {
		enableOtel(Level.Commands);

		logError("plugin-load-failed", new Error("boom"));
		logWarn("cookie-decrypt-failed", new Error("boom"));

		expect(startSpan).toHaveBeenCalledTimes(2);
	});

	test("logging turned off writes nothing", () => {
		enableOtel(Level.Off);

		logError("plugin-load-failed", new Error("boom"));

		expect(startSpan).not.toHaveBeenCalled();
	});

	test("before logging starts the failure still reaches the console", () => {
		delete (globalThis as never as { otel?: unknown }).otel;
		const error = jest.spyOn(console, "error").mockImplementation(() => {});

		logError("plugin-load-failed", undefined, { id: "p1" });

		expect(error).toHaveBeenCalledWith("plugin-load-failed", { id: "p1" });
		error.mockRestore();
	});
});
