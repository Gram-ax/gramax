import type { AppConfig } from "@app/config/AppConfig";
import type { Event, OnErrorCallback } from "@bugsnag/js";

const mockStart = jest.fn();

jest.mock("@dynamicImports/bugsnag", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => Promise.resolve({ default: { isStarted: () => false, start: mockStart } }),
}));

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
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
});
