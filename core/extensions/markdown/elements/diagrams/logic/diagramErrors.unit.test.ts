import { ResourceEmptyError, ResourceNotFoundError } from "@core-ui/ContextServices/ResourceService/errors";
import sendBug from "@ext/bugsnag/logic/sendBug";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { Level } from "@ext/loggers/opentelemetry/span";
import { context as apiContext, trace as apiTrace, SpanStatusCode } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base";
import { ExpectedDiagramError, reportDiagramError } from "./diagramErrors";

jest.mock("@ext/bugsnag/logic/sendBug", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(async () => undefined),
}));

describe("Diagram failures sent to diagnostics", () => {
	let exporter: InMemorySpanExporter;
	let provider: BasicTracerProvider;
	const contextManager = new AsyncLocalStorageContextManager();
	const context = { type: "Mermaid", phase: "render" };
	let now = Date.now();

	beforeAll(() => apiContext.setGlobalContextManager(contextManager.enable()));
	afterAll(() => apiContext.disable());
	beforeEach(() => {
		now += 60_001;
		jest.spyOn(Date, "now").mockImplementation(() => now);
		exporter = new InMemorySpanExporter();
		provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
		(globalThis as { otel?: unknown }).otel = {
			traceApi: apiTrace,
			tracerApi: provider.getTracer("diagram-test"),
			registered: true,
			logLevel: Level.Commands,
		};
		jest.mocked(sendBug).mockClear();
	});
	afterEach(async () => {
		await provider.shutdown();
		jest.restoreAllMocks();
		delete (globalThis as { otel?: unknown }).otel;
	});

	test.each([
		["missing file", new ResourceNotFoundError("missing.mermaid")],
		["empty file", new ResourceEmptyError("empty.mermaid")],
		["invalid syntax", new ExpectedDiagramError("Invalid diagram syntax")],
		[
			"unavailable diagram module",
			new TypeError("Failed to fetch dynamically imported module: https://example.test/diagram.js"),
		],
	])("does not report a recognized input failure: %s", (_, error) => {
		reportDiagramError(error, context);

		expect(exporter.getFinishedSpans()).toHaveLength(0);
		expect(sendBug).not.toHaveBeenCalled();
	});

	test("nested render and export catches report the same failure once", () => {
		const error = new Error("renderer broke");
		reportDiagramError(error, context);
		reportDiagramError(error, { ...context, phase: "word-export" });
		expect(exporter.getFinishedSpans()).toHaveLength(1);
		expect(sendBug).toHaveBeenCalledTimes(1);
	});

	test("repeated fresh exceptions from the same preview produce one report", () => {
		for (let attempt = 0; attempt < 20; attempt++)
			reportDiagramError(new TypeError("preview renderer broke"), context);
		expect(exporter.getFinishedSpans()).toHaveLength(1);
		expect(sendBug).toHaveBeenCalledTimes(1);
	});

	test("the same failure can be reported again after the deduplication window", () => {
		reportDiagramError(new Error("recurring renderer failure"), context);
		now += 60_001;
		reportDiagramError(new Error("recurring renderer failure"), context);
		expect(exporter.getFinishedSpans()).toHaveLength(2);
		expect(sendBug).toHaveBeenCalledTimes(2);
	});

	test("the bounded cache evicts old error keys while retaining recent ones", () => {
		reportDiagramError(new Error("oldest cache entry"), context);
		for (let index = 0; index < 500; index++) reportDiagramError(new Error(`distinct failure ${index}`), context);
		reportDiagramError(new Error("oldest cache entry"), context);
		reportDiagramError(new Error("distinct failure 499"), context);
		expect(exporter.getFinishedSpans()).toHaveLength(502);
		expect(sendBug).toHaveBeenCalledTimes(502);
	});

	test("an unexpected failure keeps its stack in both the error span and the Bugsnag report", () => {
		const error = new TypeError("renderer tried to read undefined");
		reportDiagramError(error, context);

		const [span] = exporter.getFinishedSpans();
		expect(span.status).toMatchObject({ code: SpanStatusCode.ERROR, message: error.message });
		expect(span.events).toContainEqual(
			expect.objectContaining({
				name: "exception",
				attributes: expect.objectContaining({ "exception.stacktrace": error.stack }),
			}),
		);
		expect(sendBug).toHaveBeenCalledWith(error, expect.any(Function));
		const addMetadata = jest.fn();
		jest.mocked(sendBug).mock.calls[0][1]({ addMetadata } as never, () => {});
		expect(addMetadata).toHaveBeenCalledWith("diagram", context);
	});

	test("an unclassified DefaultError is not discarded by Bugsnag's expected-error filter", () => {
		const error = new DefaultError("Unrecognized renderer response", new Error("HTTP 502"));
		reportDiagramError(error, context);

		const [reported] = jest.mocked(sendBug).mock.calls[0];
		expect(reported).not.toBeInstanceOf(DefaultError);
		expect(reported).toBe(error.cause);
		expect(exporter.getFinishedSpans()[0].events).toContainEqual(
			expect.objectContaining({
				name: "exception",
				attributes: expect.objectContaining({ "exception.stacktrace": error.cause.stack }),
			}),
		);
		expect(exporter.getFinishedSpans()[0].status.code).toBe(SpanStatusCode.ERROR);
	});

	test("unknown errors survive the capture-level filter", () => {
		globalThis.otel.logLevel = Level.Off;
		reportDiagramError(new Error("renderer broke"), context);
		expect(exporter.getFinishedSpans()[0]?.status.code).toBe(SpanStatusCode.ERROR);
		expect(sendBug).toHaveBeenCalledTimes(1);
	});

	test("a non-Error rejection is still reported", () => {
		reportDiagramError("renderer rejected without an Error", context);
		expect(exporter.getFinishedSpans()[0].status.message).toContain("renderer rejected without an Error");
		expect(jest.mocked(sendBug).mock.calls[0][0]).toBeInstanceOf(Error);
	});
});
