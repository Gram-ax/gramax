import t from "@ext/localization/locale/translate";
import {
	canRecordDiagnostics,
	isRecordingDiagnostics,
	startDiagnostics,
} from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import { exportLogs } from "@ext/loggers/opentelemetry/exportLogs";
import { getStoredLogLevel } from "@ext/loggers/opentelemetry/logLevel";
import { Level } from "@ext/loggers/opentelemetry/span";
import { Button } from "@ui-kit/Button";

/** A running recording is saved to a file: there is no receiving side to send it to yet. */
export const SessionDiagnosticsAction = () => {
	if (!canRecordDiagnostics()) return null;
	const recording = isRecordingDiagnostics() || getStoredLogLevel() === Level.Full;

	return (
		<Button
			className="w-full lg:w-auto"
			onClick={recording ? () => void exportLogs("session") : startDiagnostics}
			variant="outline"
		>
			{recording ? t("app-settings.diagnostics.save") : t("app-settings.diagnostics.enable")}
		</Button>
	);
};

export default SessionDiagnosticsAction;
