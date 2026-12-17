import type { AppConfig } from "@app/config/AppConfig";
import type { Event, OnErrorCallback } from "@bugsnag/js";

const mockStart = jest.fn();
const mockAddOnError = jest.fn();
let mockStarted = false;

jest.mock("@dynamicImports/bugsnag", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () =>
		Promise.resolve({ default: { isStarted: () => mockStarted, start: mockStart, addOnError: mockAddOnError } }),
}));

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
}));

jest.mock("@ext/loggers/diagnostics/logic/sessionId", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => "b7f3c0a2",
}));

let mockRecentSpans: { name: string }[] = [{ name: "catalog-open" }];

jest.mock("@ext/loggers/opentelemetry", () => ({
	...jest.requireActual("@ext/loggers/opentelemetry"),
	getRecentSpans: () => mockRecentSpans,
}));

import BugsnagLogger from "./BugsnagLogger";

const config = {
	bugsnagApiKey: "key",
	buildVersion: "2026.10.0",
	tokens: { cookie: null, share: null, healthcheck: null },
	admin: { login: null, password: null },
	mail: { user: null, password: null },
	portalAi: { token: null },
} as unknown as AppConfig;

const makeEvent = (errorMessage: string) =>
	({
		errors: [{ errorMessage, stacktrace: [] }],
		addMetadata: jest.fn(),
	}) as unknown as Event;

const getOnError = async (): Promise<OnErrorCallback> => {
	mockStart.mockClear();
	await BugsnagLogger.init(config);
	expect(mockStart).toHaveBeenCalledTimes(1);
	return mockStart.mock.calls[0][0].onError;
};

describe("BugsnagLogger onError", () => {
	test("drops the browser's ResizeObserver loop warning", async () => {
		const onError = await getOnError();

		expect(onError(makeEvent("ResizeObserver loop completed with undelivered notifications."), () => {})).toBe(
			false,
		);
		expect(onError(makeEvent("ResizeObserver loop limit exceeded"), () => {})).toBe(false);
	});

	test("keeps other errors and prefixes them with the environment", async () => {
		const onError = await getOnError();
		const event = makeEvent("Cannot read properties of undefined");

		expect(onError(event, () => {})).not.toBe(false);
		expect(event.errors[0].errorMessage).toBe("[WEB] Cannot read properties of undefined");
	});

	test("an error Bugsnag caught by itself carries the session code and the recent operations", async () => {
		const onError = await getOnError();
		const event = makeEvent("Uncaught TypeError: x is undefined");

		void onError(event, () => {});

		expect(event.addMetadata).toHaveBeenCalledWith("session", { id: "b7f3c0a2" });
		expect(event.addMetadata).toHaveBeenCalledWith("logs", { spans: [{ name: "catalog-open" }] });
	});

	test("a report keeps the latest 100 operations, so it stays under Bugsnag's size limit", async () => {
		mockRecentSpans = Array.from({ length: 200 }, (_, i) => ({ name: `op-${i}` }));
		const onError = await getOnError();
		const event = makeEvent("Uncaught TypeError: x is undefined");

		void onError(event, () => {});

		const [, logs] = jest.mocked(event.addMetadata).mock.calls.find(([section]) => section === "logs");
		expect(logs).toEqual({ spans: mockRecentSpans.slice(100) });
		mockRecentSpans = [{ name: "catalog-open" }];
	});

	test("an error reported after the UI started Bugsnag first is scrubbed and carries the session code too", async () => {
		mockStarted = true;
		mockStart.mockClear();
		try {
			await BugsnagLogger.init(config);
		} finally {
			mockStarted = false;
		}
		const onError: OnErrorCallback = mockAddOnError.mock.calls[0][0];
		const event = makeEvent("Uncaught TypeError: x is undefined");

		void onError(event, () => {});

		expect(mockStart).not.toHaveBeenCalled();
		expect(event.addMetadata).toHaveBeenCalledWith("session", { id: "b7f3c0a2" });
	});
});
