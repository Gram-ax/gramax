import t from "@ext/localization/locale/translate";
import { dismiss, toast } from "@ui-kit/Toast";

/** Fixed id so repeated calls update one toast instead of stacking copies. */
const RECORDING_TOAST_ID = "diagnostics-recording";

/** Never expires: it is the recording's state (~200 MB/hour) and goes away only when the recording ends. */
export const showRecordingToast = (onStop: () => void) =>
	toast(t("app-settings.diagnostics.recording"), {
		icon: "circle-dot",
		// Red on the dot only: a recording the user started is not an error.
		iconClassName: "text-status-error animate-pulse",
		id: RECORDING_TOAST_ID,
		size: "md",
		duration: Number.POSITIVE_INFINITY,
		// Both needed: `dismissible` blocks the swipe, `closeAction` removes the ✕.
		dismissible: false,
		closeAction: false,
		primaryAction: { title: t("app-settings.diagnostics.stop-recording"), onClick: onStop },
	});

// Returns nothing: callers use it as a `useEffect` cleanup, which may not return a value.
export const hideRecordingToast = () => {
	dismiss(RECORDING_TOAST_ID);
};
