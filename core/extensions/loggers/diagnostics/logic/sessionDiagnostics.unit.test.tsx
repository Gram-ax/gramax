/**
 * @jest-environment jsdom
 */

import { applyLoggingPatch } from "@ext/loggers/opentelemetry/logLevel";
import { Level } from "@ext/loggers/opentelemetry/span";
import { act, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import {
	bootLogLevel,
	isRecordingDiagnostics,
	startDiagnostics,
	stopDiagnostics,
	useIsRecordingDiagnostics,
} from "./sessionDiagnostics";

jest.mock("@ext/loggers/opentelemetry/logLevel", () => ({
	applyLoggingPatch: jest.fn(async () => {}),
	getStoredLogLevel: jest.fn(() => "important"),
}));

beforeEach(() => {
	localStorage.clear();
	jest.mocked(applyLoggingPatch).mockClear();
});

describe("recording diagnostics", () => {
	test("starting switches the running app to the full level at once", async () => {
		await startDiagnostics();

		expect(applyLoggingPatch).toHaveBeenCalledWith({ "logging.level": Level.Full });
		expect(isRecordingDiagnostics()).toBe(true);
	});

	test("stopping brings back the level the app had before", async () => {
		await startDiagnostics();
		await stopDiagnostics();

		expect(applyLoggingPatch).toHaveBeenLastCalledWith({ "logging.level": "important" });
		expect(isRecordingDiagnostics()).toBe(false);
	});

	test("stopping without a recording changes nothing", async () => {
		await stopDiagnostics();

		expect(applyLoggingPatch).not.toHaveBeenCalled();
	});

	test("a reload during a recording boots at the full level, and after it at the stored one", async () => {
		await startDiagnostics();
		expect(bootLogLevel()).toBe(Level.Full);

		await stopDiagnostics();
		expect(bootLogLevel()).toBe("important");
	});

	test("the interface learns of a start and a stop without a reload", async () => {
		const { result } = renderHook(() => useIsRecordingDiagnostics());
		expect(result.current).toBe(false);

		await act(startDiagnostics);
		expect(result.current).toBe(true);

		await act(stopDiagnostics);
		expect(result.current).toBe(false);
	});
});

describe("rendering on the server", () => {
	test("a static build reports that nothing is being recorded", () => {
		const Probe = () => <>{String(useIsRecordingDiagnostics())}</>;

		expect(renderToString(<Probe />)).toBe("false");
	});
});
