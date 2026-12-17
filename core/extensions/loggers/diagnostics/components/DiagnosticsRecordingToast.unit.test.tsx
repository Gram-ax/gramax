/**
 * @jest-environment jsdom
 */

import { stopDiagnostics, useIsRecordingDiagnostics } from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import { useDiagnosticsReceiverUrl } from "@ext/loggers/diagnostics/logic/uploadDiagnostics";
import { act, render, screen } from "@testing-library/react";
import DiagnosticsRecordingToast from "./DiagnosticsRecordingToast";
import { showRecordingToast } from "./recordingToast";

jest.mock("./recordingToast", () => ({ hideRecordingToast: jest.fn(), showRecordingToast: jest.fn() }));
jest.mock("./SendDiagnosticsFlow", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => <div>flow</div>,
}));
jest.mock("@ext/loggers/diagnostics/logic/sessionDiagnostics", () => ({
	stopDiagnostics: jest.fn(),
	useIsRecordingDiagnostics: jest.fn(),
}));
jest.mock("@ext/loggers/diagnostics/logic/uploadDiagnostics", () => ({ useDiagnosticsReceiverUrl: jest.fn() }));

const pressStop = () => act(() => jest.mocked(showRecordingToast).mock.calls[0][0]());

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(useIsRecordingDiagnostics).mockReturnValue(true);
	jest.mocked(useDiagnosticsReceiverUrl).mockReturnValue("https://receiver.example");
});

describe("the recording toast", () => {
	test("is not shown while nothing is recorded", () => {
		jest.mocked(useIsRecordingDiagnostics).mockReturnValue(false);

		render(<DiagnosticsRecordingToast />);

		expect(showRecordingToast).not.toHaveBeenCalled();
	});

	test("stop ends the recording and offers to send it", () => {
		render(<DiagnosticsRecordingToast />);
		expect(screen.queryByText("flow")).toBeNull();

		pressStop();

		expect(stopDiagnostics).toHaveBeenCalled();
		expect(screen.getByText("flow")).toBeTruthy();
	});

	test("an install with no receiver only stops", () => {
		jest.mocked(useDiagnosticsReceiverUrl).mockReturnValue(null);
		render(<DiagnosticsRecordingToast />);

		pressStop();

		expect(stopDiagnostics).toHaveBeenCalled();
		expect(screen.queryByText("flow")).toBeNull();
	});
});
