/**
 * @jest-environment jsdom
 */

import { useDiagnosticsReceiverUrl } from "@ext/loggers/diagnostics/logic/uploadDiagnostics";
import { exportLogs } from "@ext/loggers/opentelemetry/exportLogs";
import { getStoredLogLevel } from "@ext/loggers/opentelemetry/logLevel";
import { fireEvent, render, screen } from "@testing-library/react";
import SessionDiagnosticsAction from "./SessionDiagnosticsAction";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/loggers/diagnostics/logic/sessionDiagnostics", () => ({
	canRecordDiagnostics: () => true,
	startDiagnostics: jest.fn(),
	useIsRecordingDiagnostics: () => false,
}));
jest.mock("@ext/loggers/diagnostics/logic/uploadDiagnostics", () => ({
	DIAGNOSTICS_LOG_SCOPE: "7d",
	useDiagnosticsReceiverUrl: jest.fn(),
}));
jest.mock("@ext/loggers/opentelemetry/exportLogs", () => ({ exportLogs: jest.fn() }));
jest.mock("@ext/loggers/opentelemetry/logLevel", () => ({ getStoredLogLevel: jest.fn() }));
jest.mock("./SendDiagnosticsFlow", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => <div>flow</div>,
}));

const buttons = () => screen.getAllByRole("button").map((button) => button.textContent);

beforeEach(() => {
	jest.mocked(useDiagnosticsReceiverUrl).mockReturnValue("https://receiver.example");
	jest.mocked(getStoredLogLevel).mockReturnValue("important" as never);
	jest.mocked(exportLogs).mockClear();
});

describe("the error dialog's diagnostics action", () => {
	test("logs can be sent right away, and tracing can be turned on", () => {
		render(<SessionDiagnosticsAction />);

		expect(buttons()).toEqual(["app-settings.diagnostics.enable", "app-settings.diagnostics.send-logs"]);
	});

	test("sending asks first", () => {
		render(<SessionDiagnosticsAction />);

		fireEvent.click(screen.getByRole("button", { name: "app-settings.diagnostics.send-logs" }));

		expect(screen.getByText("flow")).toBeTruthy();
	});

	test("a running recording is what gets sent", () => {
		jest.mocked(getStoredLogLevel).mockReturnValue("full" as never);

		render(<SessionDiagnosticsAction />);

		expect(buttons()).toEqual(["app-settings.diagnostics.send"]);
	});

	test("an install with no receiver saves to a file and never opens the sending flow", () => {
		jest.mocked(useDiagnosticsReceiverUrl).mockReturnValue(null);
		jest.mocked(getStoredLogLevel).mockReturnValue("full" as never);

		render(<SessionDiagnosticsAction />);
		fireEvent.click(screen.getByRole("button", { name: "app-settings.diagnostics.save" }));

		expect(exportLogs).toHaveBeenCalledWith("7d");
		expect(screen.queryByText("flow")).toBeNull();
	});
});
