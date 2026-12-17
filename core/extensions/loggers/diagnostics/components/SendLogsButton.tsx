import t from "@ext/localization/locale/translate";
import SendDiagnosticsFlow from "@ext/loggers/diagnostics/components/SendDiagnosticsFlow";
import { canRecordDiagnostics } from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import { useDiagnosticsReceiverUrl } from "@ext/loggers/diagnostics/logic/uploadDiagnostics";
import { Button } from "@ui-kit/Button";
import { useState } from "react";

/** For a problem no error dialog ever showed: a freeze, a wrong result, a crash on the previous run. */
export const SendLogsButton = () => {
	const receiverUrl = useDiagnosticsReceiverUrl();
	const [sending, setSending] = useState(false);
	if (!receiverUrl || !canRecordDiagnostics()) return null;

	return (
		<>
			<Button onClick={() => setSending(true)} type="button" variant="outline">
				{t("app-settings.diagnostics.send-logs")}
			</Button>
			{sending && <SendDiagnosticsFlow onClose={() => setSending(false)} receiverUrl={receiverUrl} />}
		</>
	);
};

export default SendLogsButton;
