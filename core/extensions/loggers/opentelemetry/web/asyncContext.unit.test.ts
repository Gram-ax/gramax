/**
 * @jest-environment node
 */
import { context, trace } from "@opentelemetry/api";
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base";
import { asyncContextPlugin, restoreContextAfterAwait } from "../../../../../scripts/plugins/asyncContextPlugin";
import { AsyncContextManager } from "./AsyncContextManager";
import { activeContext, rememberContext, restoreContext, runInContext } from "./asyncContext";

const exporter = new InMemorySpanExporter();
const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
const tracer = provider.getTracer("test");
const manager = new AsyncContextManager();

const traced = async <T>(name: string, fn: () => Promise<T> | T): Promise<T> =>
	tracer.startActiveSpan(name, async (span) => {
		try {
			return await fn();
		} finally {
			span.end();
		}
	});

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));

/** Runs source through the plugin the way the build does, with the helpers it imports. */
const compile = (source: string, plain = false) => {
	const wrapped = `const __main = () => {${source}};`;
	const output = plain ? wrapped : (restoreContextAfterAwait(wrapped)?.code ?? wrapped);
	const body = output.replace(/^import\{.*?\}from"[^"]+";/, "");
	return new Function("__gxS", "__gxR", "traced", "tick", "activeName", `"use strict";${body}return __main();`);
};

const activeName = () => (trace.getActiveSpan() as unknown as { name?: string } | undefined)?.name ?? null;

const run = async (source: string, plain = false) =>
	compile(source, plain)(rememberContext, restoreContext, traced, tick, activeName) as Promise<unknown>;

/** child → parent, by name. */
const tree = () => {
	const spans = exporter.getFinishedSpans();
	const nameById = new Map(spans.map((s) => [s.spanContext().spanId, s.name]));
	return Object.fromEntries(spans.map((s) => [s.name, nameById.get(s.parentSpanContext?.spanId ?? "") ?? null]));
};

beforeAll(() => {
	context.setGlobalContextManager(manager.enable());
	trace.setGlobalTracerProvider(provider);
});

afterAll(() => {
	context.disable();
	manager.disable();
});

beforeEach(() => exporter.reset());

describe("span tree across await", () => {
	test("a child after an await stays under its parent", async () => {
		await run(`return (async () => {
			await traced("parent", async () => {
				await tick();
				await traced("child", async () => { await tick(); });
			});
		})();`);

		expect(tree()).toEqual({ child: "parent", parent: null });
	});

	test("the same code without the plugin loses the parent", async () => {
		await run(
			`return (async () => {
				await traced("parent", async () => {
					await tick();
					await traced("child", async () => { await tick(); });
				});
			})();`,
			true,
		);

		expect(tree()).toEqual({ child: null, parent: null });
	});

	test("parallel operations do not take each other's children", async () => {
		await run(`
			const work = async (name, wait) => {
				await traced(name, async () => {
					for (let i = 0; i < wait; i++) await tick();
					await traced(name + "-child", async () => { await tick(); });
				});
			};
			return Promise.all([work("a", 3), work("b", 1), work("c", 2)]);
		`);

		expect(tree()).toEqual({
			a: null,
			"a-child": "a",
			b: null,
			"b-child": "b",
			c: null,
			"c-child": "c",
		});
	});

	test("catch and finally after a rejected await stay in the span", async () => {
		await run(`return traced("parent", async () => {
			try {
				await Promise.reject(new Error("no"));
			} catch {
				await traced("in-catch", () => {});
			} finally {
				await traced("in-finally", () => {});
			}
		});`);

		expect(tree()).toEqual({ "in-catch": "parent", "in-finally": "parent", parent: null });
	});

	test("for await keeps the span in its body and after the loop", async () => {
		await run(`
			async function* items() { yield 1; await tick(); yield 2; }
			return traced("parent", async () => {
				for await (const item of items()) await traced("item" + item, () => {});
				await traced("after", () => {});
			});
		`);

		expect(tree()).toEqual({ after: "parent", item1: "parent", item2: "parent", parent: null });
	});

	test("an arrow returning an object literal survives the rewrite", async () => {
		const value = await run(`
			const f = async (x) => ({ x: await x });
			return f(1);
		`);

		expect(value).toEqual({ x: 1 });
	});

	test("then and setTimeout callbacks stay in the span that scheduled them", async () => {
		await run(`return traced("parent", () => new Promise((resolve) => {
			tick().then(() => traced("in-then", () => {})).then(() => {
				setTimeout(() => { traced("in-timeout", () => {}).then(resolve); }, 1);
			});
		}));`);

		expect(tree()).toEqual({ "in-then": "parent", "in-timeout": "parent", parent: null });
	});
});

describe("which builds the plugin touches", () => {
	const source = "#!/usr/bin/env node\nexport const run = async () => { await 1; };";
	const transform = (ssr: boolean, id = "/app/src/index.ts") =>
		(asyncContextPlugin().transform as (code: string, id: string, options: { ssr: boolean }) => unknown)(
			source,
			id,
			{ ssr },
		);

	test("a server build stays as it is, it has AsyncLocalStorage", () => {
		expect(transform(true)).toBeNull();
	});

	test("a browser build gets the context restored", () => {
		expect(transform(false)).not.toBeNull();
	});

	test("the dependencies the dev server bundled ahead stay as they are", () => {
		expect(transform(false, "/app/.cache/vite/web/deps/chunk-ABC.js?v=1")).toBeNull();
	});
});

describe("forms of an async function", () => {
	const seenAfterAwait = (body: string) =>
		run(`
		const inner = ${body};
		return traced("parent", () => inner());
	`);

	test.each([
		["an arrow returning the await", "async () => await tick().then(activeName)"],
		["an arrow returning an await with no space", "async()=>await tick().then(activeName)"],
		["an arrow returning a parenthesized object", "async () => ({ name: await tick().then(activeName) }).name"],
		["an arrow returning an arrow's result", "async () => (async () => await tick().then(activeName))()"],
	])("%s keeps the parent", async (_, body) => {
		expect(await seenAfterAwait(body)).toBe("parent");
	});

	test("for await with a bare statement as its body keeps the parent", async () => {
		const seen = await run(`
			const items = (async function* () { yield 1; })();
			const names = [];
			const record = async (name) => names.push(name);
			return traced("parent", async () => {
				for await (const _ of items) await record(activeName())
				return [names[0], activeName()];
			});
		`);

		expect(seen).toEqual(["parent", "parent"]);
	});

	test("a labeled for await can still continue its label", async () => {
		const seen = await run(`
			const items = (async function* () { yield 1; yield 2; })();
			return traced("parent", async () => {
				const names = [];
				outer: for await (const item of items) {
					if (item === 1) continue outer;
					names.push(activeName());
				}
				return names;
			});
		`);

		expect(seen).toEqual(["parent"]);
	});
});

describe("context boundaries", () => {
	test("a macrotask right after a resumed await is outside the span", async () => {
		let afterResume: string | null = "unset";
		await run(`return traced("parent", async () => { await tick(); });`);
		await new Promise<void>((resolve) => {
			const channel = new MessageChannel();
			channel.port1.onmessage = () => {
				afterResume = activeName();
				channel.port1.close();
				resolve();
			};
			channel.port2.postMessage(0);
		});

		expect(afterResume).toBeNull();
	});

	test("a callback scheduled outside any context does not see one an async function resumed in", async () => {
		const resumes = async () => {
			const context = rememberContext();
			await null;
			restoreContext(undefined, context);
		};
		let seen: unknown = "unset";

		const resumed = runInContext("C1", () => resumes());
		await Promise.resolve().then(() => {
			seen = activeContext();
		});
		await resumed;

		expect(seen).toBeUndefined();
	});

	test("code with no await is left alone", () => {
		expect(restoreContextAfterAwait("export const f = () => 1;")).toBeNull();
		expect(restoreContextAfterAwait("export const f = async () => 1; // await")).toBeNull();
	});

	test("disable removes every patch", () => {
		manager.disable();
		const { then: nativeThen } = Promise.prototype;
		const nativeTimeout = globalThis.setTimeout;
		const local = new AsyncContextManager();

		local.enable();
		expect(Promise.prototype.then).not.toBe(nativeThen);
		local.disable();

		expect(Promise.prototype.then).toBe(nativeThen);
		expect(globalThis.setTimeout).toBe(nativeTimeout);
		manager.enable();
	});
});
