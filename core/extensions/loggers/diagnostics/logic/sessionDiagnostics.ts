import { getExecutingEnvironment } from "@app/resolveModule/env";
import { getStoredLogLevel } from "@ext/loggers/opentelemetry/logLevel";
import { Level } from "@ext/loggers/opentelemetry/span";
import { feature } from "@ext/toggleFeatures/features";

/** Present while recording; applied by reload so the level is decided once, at boot. */
const PREVIOUS_LEVEL_KEY = "gramax:diagnostics-previous-level";

// Without storage (private mode, an embed) recording cannot start, and so cannot get stuck on.
const read = (): string | null => {
	try {
		return localStorage.getItem(PREVIOUS_LEVEL_KEY);
	} catch {
		return null;
	}
};

/** Only web and desktop boot through `bootLogging`; behind a flag until traces can be uploaded. */
export const canRecordDiagnostics = (): boolean => {
	const environment = getExecutingEnvironment();
	return (environment === "web" || environment === "tauri") && feature("session-diagnostics");
};

/** True while a session recording is on. */
export const isRecordingDiagnostics = (): boolean => read() !== null;

/** The level the app boots with: the firehose while recording, the stored setting otherwise. */
export const bootLogLevel = (): Level => {
	const previous = read();
	if (previous === null) return getStoredLogLevel();
	return Level.Full;
};

/** Does not touch `logging.level`: recording is for one session, not ~200 MB/hour for good. */
export const startDiagnostics = () => {
	try {
		localStorage.setItem(PREVIOUS_LEVEL_KEY, getStoredLogLevel());
	} catch {
		return;
	}
	window.location.reload();
};

/** Drop the note and restart; boot then applies whatever the setting says. */
export const stopDiagnostics = () => {
	try {
		localStorage.removeItem(PREVIOUS_LEVEL_KEY);
	} catch {
		return;
	}
	window.location.reload();
};
