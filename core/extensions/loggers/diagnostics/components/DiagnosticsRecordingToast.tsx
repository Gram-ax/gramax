import { hideRecordingToast, showRecordingToast } from "@ext/loggers/diagnostics/components/recordingToast";
import { isRecordingDiagnostics, stopDiagnostics } from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import { useEffect } from "react";

/**
 * Mounted next to `Toaster`, not by the starting dialog: the recording outlives it and survives
 * reloads. Reading on mount is enough, since the state changes only by restarting.
 */
const DiagnosticsRecordingToast = () => {
	useEffect(() => {
		if (!isRecordingDiagnostics()) return;
		showRecordingToast(stopDiagnostics);
		return hideRecordingToast;
	}, []);

	return null;
};

export default DiagnosticsRecordingToast;
