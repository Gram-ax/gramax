import TraceHint from "@ext/loggers/diagnostics/components/TraceHint";
import { canRecordDiagnostics, isRecordingDiagnostics } from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import { getStoredLogLevel } from "@ext/loggers/opentelemetry/logLevel";
import { Level } from "@ext/loggers/opentelemetry/span";

/** A build already at `full` level counts as recording: there is nothing left to turn on. */
export const SessionDiagnosticsHint = ({ details }: { details?: string }) => (
	<TraceHint
		canRecord={canRecordDiagnostics()}
		details={details}
		recording={isRecordingDiagnostics() || getStoredLogLevel() === Level.Full}
	/>
);

export default SessionDiagnosticsHint;
