import t from "@ext/localization/locale/translate";
import SendDiagnosticsButton from "@ext/loggers/diagnostics/components/SendDiagnosticsButton";
import SendDiagnosticsFlow from "@ext/loggers/diagnostics/components/SendDiagnosticsFlow";
import {
	canRecordDiagnostics,
	startDiagnostics,
	useIsRecordingDiagnostics,
} from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import { DIAGNOSTICS_LOG_SCOPE, useDiagnosticsReceiverUrl } from "@ext/loggers/diagnostics/logic/uploadDiagnostics";
import { exportLogs } from "@ext/loggers/opentelemetry/exportLogs";
import { getStoredLogLevel } from "@ext/loggers/opentelemetry/logLevel";
import { Level } from "@ext/loggers/opentelemetry/span";
import { Button } from "@ui-kit/Button";
import { useState } from "react";

export const SessionDiagnosticsAction = () => {
	const recordingSession = useIsRecordingDiagnostics();
	const receiverUrl = useDiagnosticsReceiverUrl();
	const [sending, setSending] = useState(false);
	if (!canRecordDiagnostics()) return null;
	const recording = recordingSession || getStoredLogLevel() === Level.Full;

	if (!receiverUrl)
		return (
			<Button
				className="w-full lg:w-auto"
				onClick={() => void (recording ? exportLogs(DIAGNOSTICS_LOG_SCOPE) : startDiagnostics())}
				variant="outline"
			>
				{recording ? t("app-settings.diagnostics.save") : t("app-settings.diagnostics.enable")}
			</Button>
		);

	return (
		<>
			<SendDiagnosticsButton
				onEnable={() => void startDiagnostics()}
				onSend={() => setSending(true)}
				recording={recording}
			/>
			{sending && <SendDiagnosticsFlow onClose={() => setSending(false)} receiverUrl={receiverUrl} />}
		</>
	);
};

export default SessionDiagnosticsAction;
