import type Context from "@core/Context/Context";
import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import { Level, traced } from "@ext/loggers/opentelemetry";
import { handleFsEvents } from "@ext/Watchers/FsEventsHandler";
import type { Workspace } from "@ext/workspace/Workspace";
import { context as apiContext, trace as apiTrace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base";

const catalogAt = (basePath: string) => {
	const catalog = {
		basePath: new Path(basePath),
		repo: { peekState: async () => ({ value: "default" }), resetCachedStatus: () => {} },
		toCatalogRelativePath: (path: Path) =>
			path.value.startsWith(`${basePath}/`) ? new Path(path.value.slice(basePath.length + 1)) : null,
		upgrade: () => catalog,
	};
	return catalog;
};

describe("handleFsEvents log", () => {
	const contextManager = new AsyncLocalStorageContextManager();
	let exporter: InMemorySpanExporter;

	beforeAll(() => {
		contextManager.enable();
		apiContext.setGlobalContextManager(contextManager);
	});

	afterAll(() => apiContext.disable());

	beforeEach(() => {
		exporter = new InMemorySpanExporter();
		const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
		(globalThis as { otel?: unknown }).otel = {
			traceApi: apiTrace,
			tracerApi: provider.getTracer("test"),
			registered: true,
			logLevel: Level.Important,
		};
	});

	afterEach(() => {
		delete (globalThis as { otel?: unknown }).otel;
	});

	// A catalog opened through a symlink: its base path is the link, the watcher reports the real directory.
	test("events no catalog owns are sampled at the default log level", async () => {
		const catalog = catalogAt("gramax-board");
		const workspace = {
			getContextlessCatalog: async () => catalog,
			getAllCatalogs: () => new Map([["gramax-board", catalog]]),
			getFileProvider: () => ({ rootPath: new Path("/ws") }),
			events: createEventEmitter(),
		} as unknown as Workspace;

		await traced("fs/handleEvents", () =>
			handleFsEvents({
				ctx: {} as Context,
				catalogName: "gramax-board",
				events: [
					{ relPath: "board/task.md", kind: { type: "modified" } },
					{ relPath: "board/task.md", kind: { type: "modified" } },
				],
				workspace,
				sitePresenterFactory: { fromContext: () => ({}) } as never,
			}),
		);

		const [span] = exporter.getFinishedSpans();
		const event = (name: string) => span.events.find((e) => e.name === name)?.attributes;
		expect(event("grouping")).toMatchObject({
			received: 2,
			deduped: 1,
			catalogs: 0,
			unowned: 1,
			unownedSamples: ["board/task.md"],
		});
		expect(event("open-catalog")).toMatchObject({
			catalogName: "gramax-board",
			resolved: true,
			basePath: "gramax-board",
			"ignored.outsideCatalog": 1,
			outsideCatalogSamples: ["board/task.md"],
			updated: false,
		});
	});

	test("a catalog name that resolves to nothing is visible", async () => {
		const workspace = {
			getContextlessCatalog: async () => undefined,
			getAllCatalogs: () => new Map(),
			events: createEventEmitter(),
		} as unknown as Workspace;

		await traced("fs/handleEvents", () =>
			handleFsEvents({
				ctx: {} as Context,
				catalogName: "gone",
				events: [{ relPath: "gone/a.md", kind: { type: "modified" } }],
				workspace,
				sitePresenterFactory: {} as never,
			}),
		);

		const [span] = exporter.getFinishedSpans();
		expect(span.events.find((e) => e.name === "open-catalog")?.attributes).toMatchObject({
			catalogName: "gone",
			resolved: false,
		});
	});
});
