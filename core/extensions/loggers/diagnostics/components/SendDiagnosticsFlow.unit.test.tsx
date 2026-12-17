/**
 * @jest-environment jsdom
 */

import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import saveDiagnosticsArchive from "@ext/loggers/diagnostics/logic/saveDiagnosticsArchive";
import { stopDiagnostics } from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import uploadDiagnostics from "@ext/loggers/diagnostics/logic/uploadDiagnostics";
import { act, render } from "@testing-library/react";
import SendDiagnosticsFlow from "./SendDiagnosticsFlow";

type StageProps = { id?: string; onSave?: () => void; onSend?: () => void; sending?: boolean };
let mockShown: { name: string; props: StageProps };
function mockStage(name: string) {
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: (props: StageProps) => {
			mockShown = { name, props };
			return null;
		},
	};
}

jest.mock("./SendDiagnosticsConfirm", () => {
	const stage = mockStage("confirm");
	return { ...stage, SendDiagnosticsConfirm: stage.default };
});
jest.mock("./DiagnosticsSent", () => mockStage("sent"));
jest.mock("./DiagnosticsFailed", () => mockStage("failed"));
jest.mock("@ext/loggers/diagnostics/logic/sessionDiagnostics", () => ({ stopDiagnostics: jest.fn() }));
jest.mock("@ext/loggers/diagnostics/logic/uploadDiagnostics", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	DIAGNOSTICS_LOG_SCOPE: "7d",
	default: jest.fn(),
}));
jest.mock("@ext/loggers/diagnostics/logic/saveDiagnosticsArchive", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(async () => undefined),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));

const onClose = jest.fn();
const open = () => render(<SendDiagnosticsFlow onClose={onClose} receiverUrl="https://receiver.example" />);
const confirm = () => act(async () => mockShown.props.onSend());

beforeEach(() => {
	jest.mocked(uploadDiagnostics).mockReset();
	jest.mocked(stopDiagnostics).mockClear();
	jest.mocked(saveDiagnosticsArchive).mockClear();
	jest.mocked(ErrorConfirmService.notify).mockClear();
	onClose.mockClear();
});

describe("sending logs from the dialog", () => {
	test("nothing leaves before the reader confirms", () => {
		open();

		expect(mockShown.name).toBe("confirm");
		expect(uploadDiagnostics).not.toHaveBeenCalled();
	});

	test("after sending the reader gets the code and the recording stops", async () => {
		jest.mocked(uploadDiagnostics).mockResolvedValue("b7f3c0a2");
		open();

		await confirm();

		expect(uploadDiagnostics).toHaveBeenCalledWith("https://receiver.example");
		expect(mockShown).toMatchObject({ name: "sent", props: { id: "b7f3c0a2" } });
		expect(stopDiagnostics).toHaveBeenCalled();
	});

	test("the send button is locked while logs are on their way", async () => {
		jest.mocked(uploadDiagnostics).mockReturnValue(new Promise(() => {}));
		open();

		await confirm();

		expect(mockShown).toMatchObject({ name: "confirm", props: { sending: true } });
	});

	test("when the receiver does not take them the recording keeps going and the logs can be saved", async () => {
		jest.mocked(uploadDiagnostics).mockResolvedValue(null);
		open();

		await confirm();
		expect(mockShown.name).toBe("failed");
		expect(stopDiagnostics).not.toHaveBeenCalled();

		await act(async () => mockShown.props.onSave());
		// The same cleaned archive the receiver would have got: the reader may attach it to a public issue.
		expect(saveDiagnosticsArchive).toHaveBeenCalledTimes(1);
		expect(onClose).toHaveBeenCalled();
	});

	test("a failure while building the archive is shown as what it is, not as a receiver that did not answer", async () => {
		jest.mocked(uploadDiagnostics).mockRejectedValue(new Error("read failed"));
		open();

		await confirm();

		expect(mockShown.name).not.toBe("failed");
		expect(onClose).toHaveBeenCalled();
		expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
	});
});
