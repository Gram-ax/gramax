/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { CLIENT_CLOSED_STATUS_CODE } from "@core/Api/consts";
import { MainMiddleware } from "@core/Api/middleware/MainMiddleware";
import type Middleware from "@core/Api/middleware/Middleware";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";

describe("MainMiddleware", () => {
	const makeMiddleware = (thrown: unknown, conf: Partial<Application["conf"]> = {}) => {
		const logged: Error[] = [];
		const app = {
			conf,
			logger: { logError: (error: Error) => logged.push(error) },
		} as unknown as Application;

		const middleware = new MainMiddleware("test/command")
			.init({ app, commands: {} as CommandTree })
			.SetNext({ Process: () => Promise.reject(thrown) } as unknown as Middleware);

		return { middleware, logged };
	};

	const makeRes = () => {
		const res = {
			statusCode: 0,
			headers: {},
			setHeader: () => {},
			send: () => {},
			end: () => {},
		} as unknown as ApiResponse;
		return res;
	};

	const abortError = () => Object.assign(new Error("aborted"), { name: "AbortError" });

	test("responds 499 when the client aborted the request", async () => {
		const { middleware, logged } = makeMiddleware(abortError());
		const controller = new AbortController();
		controller.abort();
		const req = { headers: {}, query: {}, body: {}, clientAbortSignal: controller.signal } as ApiRequest;
		const res = makeRes();

		await middleware.Process(req, res);

		expect(res.statusCode).toBe(CLIENT_CLOSED_STATUS_CODE);
		expect(logged).toHaveLength(0);
	});

	test("AbortError with a live client is a regular error, not 499", async () => {
		const { middleware, logged } = makeMiddleware(abortError());
		const req = { headers: {}, query: {}, body: {}, clientAbortSignal: new AbortController().signal } as ApiRequest;
		const res = makeRes();

		await middleware.Process(req, res);

		expect(res.statusCode).toBe(500);
		expect(logged).toHaveLength(1);
	});

	test("AbortError on a route without a client signal is a regular error", async () => {
		const { middleware, logged } = makeMiddleware(abortError());
		const req = { headers: {}, query: {}, body: {} } as ApiRequest;
		const res = makeRes();

		await middleware.Process(req, res);

		expect(res.statusCode).toBe(500);
		expect(logged).toHaveLength(1);
	});

	describe("with HIDE_ERROR_CAUSE", () => {
		const sentBody = async (thrown: Error) => {
			const { middleware } = makeMiddleware(thrown, { hideErrorCause: true });
			const sent: unknown[] = [];
			const res = { ...makeRes(), send: (body: unknown) => sent.push(body) } as unknown as ApiResponse;

			await middleware.Process({ headers: {}, query: {}, body: {} } as ApiRequest, res);

			return sent[0] as { stack?: string; cause: { message: string; stack?: string } };
		};

		test("sends no stacks of a failed command", async () => {
			const body = await sentBody(new Error("boom"));

			expect(body.stack).toBeUndefined();
			expect(body.cause.stack).toBeUndefined();
			expect(body.cause.message).toContain("boom");
		});

		test("sends no stacks of a DefaultError that shows its cause", async () => {
			const body = await sentBody(new DefaultError("failed", new Error("why"), { showCause: true }));

			expect(body.stack).toBeUndefined();
			expect(body.cause.stack).toBeUndefined();
			expect(body.cause.message).toBe("why");
		});
	});

	describe("a thrown value that is not an Error", () => {
		const req = () => ({ headers: {}, query: {}, body: {} }) as ApiRequest;

		test("a string keeps its text as the message", async () => {
			const { middleware, logged } = makeMiddleware("workspace is not loaded");

			await middleware.Process(req(), makeRes());

			expect(logged[0].message).toBe("test/command workspace is not loaded");
			expect(logged[0].stack).toContain("workspace is not loaded");
			expect(logged[0].stack).not.toContain("undefined");
		});

		test("an error-like object keeps its name and message", async () => {
			const { middleware, logged } = makeMiddleware({ name: "NotFound", message: "no such file" });

			await middleware.Process(req(), makeRes());

			expect(logged[0].message).toBe("test/command no such file");
			expect(logged[0].stack).toContain("NotFound");
			expect(logged[0].stack).not.toContain("undefined");
		});
	});

	test("an Error whose stack has no `Error:` header (WebKit) keeps its name and message", async () => {
		const thrown = new TypeError("x is not a function");
		thrown.stack = "handle@app.js:1:2";
		const { middleware, logged } = makeMiddleware(thrown);

		await middleware.Process({ headers: {}, query: {}, body: {} } as ApiRequest, makeRes());

		expect(logged[0].stack).toContain("TypeError");
		expect(logged[0].stack).toContain("x is not a function");
		expect(logged[0].stack).toContain("handle@app.js:1:2");
	});
});
