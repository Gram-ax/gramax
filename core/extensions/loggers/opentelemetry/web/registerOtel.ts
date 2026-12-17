import { env, getExecutingEnvironment } from "@app/resolveModule/env";
import type * as sdk from "@opentelemetry/sdk-trace-base";
import assert from "assert";
import { ConsoleLogExporter } from "../exporters/debug";
import IndexedDbExporter from "../exporters/indexed-db";
import TauriEventExporter from "../exporters/tauri-event";
import { getActiveLogLevel, pushLogLevelToRust } from "../logLevel";
import BufferedSpanProcessor from "../proccessors/buffered";
import DetectHangSpanProcessor from "../proccessors/detect-hang";
import { AsyncContextManager } from "./AsyncContextManager";

const flushWhenThePageMayDie = (processor: BufferedSpanProcessor) => {
	const flush = () => void processor.forceFlush();
	for (const event of ["pagehide", "error", "unhandledrejection"]) window.addEventListener(event, flush);
};

const registerWeb = async (): Promise<void> => {
	const platform = getExecutingEnvironment();

	const [
		{ trace: traceWeb },
		{ registerInstrumentations },
		{ LongTaskInstrumentation },
		{ SimpleSpanProcessor },
		{ WebTracerProvider },
	] = await Promise.all([
		import("@opentelemetry/api"),
		import("@opentelemetry/instrumentation"),
		import("@opentelemetry/instrumentation-long-task"),
		import("@opentelemetry/sdk-trace-base"),
		import("@opentelemetry/sdk-trace-web"),
	]);

	globalThis.otel.traceApi = traceWeb;

	const exporters: sdk.SpanExporter[] = [];
	if (platform === "tauri") {
		// Desktop persists spans through the Rust NDJSON pipeline (TauriEventExporter → "otel" → gx-*.ndjson).
		// IndexedDB would be a redundant second store there, so it stays web-only; export reads the ndjson files.
		exporters.push(await TauriEventExporter.init());
	} else {
		globalThis.otel.indexedDbExporter = await IndexedDbExporter.init();
		exporters.push(globalThis.otel.indexedDbExporter);
	}

	globalThis.otel.bufferedSpanProcessor = new BufferedSpanProcessor(exporters);

	const provider = new WebTracerProvider({
		spanProcessors: [
			new DetectHangSpanProcessor(
				[
					new SimpleSpanProcessor(new ConsoleLogExporter({ level: "debug" })),
					globalThis.otel.bufferedSpanProcessor,
				],
				20_000,
				125_000,
			),
		],
	});

	provider.register({ contextManager: new AsyncContextManager() });
	flushWhenThePageMayDie(globalThis.otel.bufferedSpanProcessor);
	registerInstrumentations({ instrumentations: [new LongTaskInstrumentation()] });

	globalThis.otel.tracerApi = provider.getTracer("app", env("GRAMAX_VERSION"));

	globalThis.otel.logLevel = getActiveLogLevel();
	if (platform === "tauri") {
		void pushLogLevelToRust(globalThis.otel.logLevel);
	}
};

export const registerOtel = async (): Promise<void> => {
	globalThis.otel = {};
	assert(!globalThis.otel.registered, "can not register otel twice");
	await registerWeb();
	globalThis.otel.registered = true;
};
