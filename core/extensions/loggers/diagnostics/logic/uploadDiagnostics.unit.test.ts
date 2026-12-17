/**
 * @jest-environment jsdom
 */

import { TextDecoder, TextEncoder } from "node:util";
import { getConfig } from "@app/config/AppConfig";
import { readLogFiles } from "@ext/loggers/opentelemetry/exportLogs";
import { renderHook } from "@testing-library/react";
import JSZip from "jszip";
import uploadDiagnostics, { UPLOAD_TIMEOUT_MS, useDiagnosticsReceiverUrl } from "./uploadDiagnostics";

Object.assign(globalThis, { TextDecoder, TextEncoder });

let mockConf: { enterprise?: { gesUrl: string } } | undefined;
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return mockConf && { conf: mockConf };
		},
	},
}));
jest.mock("@app/config/AppConfig", () => ({
	DEFAULT_TELEMETRY_URL: "https://receiver.example",
	getConfig: jest.fn(),
}));
jest.mock("@app/resolveModule/env", () => ({ getExecutingEnvironment: () => "tauri" }));
jest.mock("@ext/loggers/opentelemetry/exportLogs", () => ({ readLogFiles: jest.fn() }));
jest.mock("@ext/loggers/opentelemetry", () => ({
	Level: { Commands: "commands" },
	traced: (_name: string, _options: unknown, fn: () => unknown) => fn(),
}));
jest.mock("./sessionId", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => "b7f3c0a2",
}));

const fetchMock = jest.fn();

const sentArchive = async () => {
	const body = fetchMock.mock.calls[0][1].body as Uint8Array;
	return JSZip.loadAsync(body);
};

beforeEach(() => {
	mockConf = {};
	fetchMock.mockReset().mockResolvedValue({ ok: true });
	globalThis.fetch = fetchMock as unknown as typeof fetch;
	jest.mocked(getConfig).mockReturnValue({ buildVersion: "2026.11.3", telemetryUrl: null } as never);
	jest.mocked(readLogFiles).mockResolvedValue([["gramax.ndjson", '{"name":"open"}']]);
});

describe("sending logs", () => {
	test("posts the archive to the receiver under the session id", async () => {
		await expect(uploadDiagnostics("https://receiver.example")).resolves.toBe("b7f3c0a2");

		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe("https://receiver.example/upload");
		expect(init.method).toBe("POST");
		expect(init.headers).toEqual({ "Content-Type": "application/zip", "X-Session-Id": "b7f3c0a2" });
	});

	test("the archive reaches back to earlier runs", async () => {
		await uploadDiagnostics("https://receiver.example");

		expect(readLogFiles).toHaveBeenCalledWith("7d");
		expect(await (await sentArchive()).file("logs/gramax.ndjson").async("string")).toBe('{"name":"open"}');
	});

	test("a log written before logs were cleaned goes out clean", async () => {
		const article = "# Salaries\n\nThe private text of an article.";
		jest.mocked(readLogFiles).mockResolvedValue([
			[
				"old.ndjson",
				[
					JSON.stringify({
						attrs: { content: article, email: "reader@example.com", path: "/Users/reader/catalog/a.md" },
						args: JSON.stringify([`/Users/reader/catalog/a.md`, article]),
						duration: 12,
						name: "write",
					}),
					"not json from reader@example.com",
				].join("\n"),
			],
		]);

		await uploadDiagnostics("https://receiver.example");

		const text = await (await sentArchive()).file("logs/old.ndjson").async("string");
		expect(text).not.toContain("reader@example.com");
		expect(text).not.toContain("/Users/reader");
		expect(text).not.toContain("Salaries");
		const [record] = text.split("\n");
		expect(JSON.parse(record)).toMatchObject({ duration: 12, name: "write" });
	});

	test("the environment file names the version, platform, system and browser and nothing about the person", async () => {
		await uploadDiagnostics("https://receiver.example");

		const env = JSON.parse(await (await sentArchive()).file("env.json").async("string"));
		expect(env).toEqual({
			platform: "tauri",
			sessionId: "b7f3c0a2",
			userAgent: navigator.userAgent,
			version: "2026.11.3",
		});
	});

	test.each([
		["refuses a size", 413],
		["limits the rate", 429],
		["fails", 502],
	])("no code when the receiver %s", async (_title, status) => {
		fetchMock.mockResolvedValue({ ok: false, status });

		await expect(uploadDiagnostics("https://receiver.example")).resolves.toBeNull();
	});

	test("no code when the receiver takes the archive and never answers", async () => {
		jest.useFakeTimers({ doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
		try {
			fetchMock.mockImplementation(
				(_url: string, init: RequestInit) =>
					new Promise((_resolve, reject) =>
						init.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
					),
			);

			const result = uploadDiagnostics("https://receiver.example");
			while (fetchMock.mock.calls.length === 0) await new Promise((resolve) => setImmediate(resolve));
			jest.advanceTimersByTime(UPLOAD_TIMEOUT_MS);

			await expect(result).resolves.toBeNull();
		} finally {
			jest.useRealTimers();
		}
	});

	test("no code without a network", async () => {
		fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

		await expect(uploadDiagnostics("https://receiver.example")).resolves.toBeNull();
	});
});

describe("where logs go", () => {
	const url = () => renderHook(() => useDiagnosticsReceiverUrl()).result.current;

	test("a regular install sends to the default receiver", () => {
		expect(url()).toBe("https://receiver.example");
	});

	test("an enterprise install has no receiver unless it names its own", () => {
		mockConf = { enterprise: { gesUrl: "https://ges.example" } };

		expect(url()).toBeNull();
	});

	test("an enterprise install sends to the address it names", () => {
		mockConf = { enterprise: { gesUrl: "https://ges.example" } };
		jest.mocked(getConfig).mockReturnValue({ telemetryUrl: "https://own.example" } as never);

		expect(url()).toBe("https://own.example");
	});

	test("outside the page context nothing is sent, since the install may be an enterprise one", () => {
		mockConf = undefined;

		expect(url()).toBeNull();
	});
});
