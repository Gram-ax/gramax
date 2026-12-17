import { hideRecordingToast, showRecordingToast } from "@ext/loggers/diagnostics/components/recordingToast";
import SendDiagnosticsFlow from "@ext/loggers/diagnostics/components/SendDiagnosticsFlow";
import { stopDiagnostics, useIsRecordingDiagnostics } from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import { useDiagnosticsReceiverUrl } from "@ext/loggers/diagnostics/logic/uploadDiagnostics";
import { useEffect, useState } from "react";

/** Mounted once per page, not by the starting dialog: the recording outlives it and survives reloads. */
const DiagnosticsRecordingToast = () => {
	const recording = useIsRecordingDiagnostics();
	const receiverUrl = useDiagnosticsReceiverUrl();
	const [sending, setSending] = useState(false);

	useEffect(() => {
		if (!recording) return;
		showRecordingToast(() => {
			void stopDiagnostics();
			setSending(true);
		});
		return hideRecordingToast;
	}, [recording]);

	if (!sending || !receiverUrl) return null;
	return <SendDiagnosticsFlow onClose={() => setSending(false)} receiverUrl={receiverUrl} />;
};

export default DiagnosticsRecordingToast;
