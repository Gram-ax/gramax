import { getExecutingEnvironment } from "@app/resolveModule/env";
import { applyLoggingPatch, getStoredLogLevel } from "@ext/loggers/opentelemetry/logLevel";
import { Level } from "@ext/loggers/opentelemetry/span";
import { useSyncExternalStore } from "react";

/** Present while recording: it survives a reload, and boot picks the level up from it. */
const PREVIOUS_LEVEL_KEY = "gramax:diagnostics-previous-level";

// Without storage (private mode, an embed) recording cannot start, and so cannot get stuck on.
const read = (): string | null => {
	try {
		return localStorage.getItem(PREVIOUS_LEVEL_KEY);
	} catch {
		return null;
	}
};

/** Only web and desktop boot through `bootLogging`. */
export const canRecordDiagnostics = (): boolean => {
	const environment = getExecutingEnvironment();
	return environment === "web" || environment === "tauri";
};

/** True while a session recording is on. */
export const isRecordingDiagnostics = (): boolean => read() !== null;

/** The level the app boots with: the firehose while recording, the stored setting otherwise. */
export const bootLogLevel = (): Level => {
	const previous = read();
	if (previous === null) return getStoredLogLevel();
	return Level.Full;
};

const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

const applyLevelAndNotify = async (level: string) => {
	await applyLoggingPatch({ "logging.level": level });
	for (const listener of listeners) listener();
};

export const useIsRecordingDiagnostics = () => useSyncExternalStore(subscribe, isRecordingDiagnostics, () => false);

/** Does not touch `logging.level`: recording is for one session, not for good. */
export const startDiagnostics = async () => {
	try {
		localStorage.setItem(PREVIOUS_LEVEL_KEY, getStoredLogLevel());
	} catch {
		return;
	}
	await applyLevelAndNotify(Level.Full);
};

export const stopDiagnostics = async () => {
	const previous = read();
	if (previous === null) return;
	try {
		localStorage.removeItem(PREVIOUS_LEVEL_KEY);
	} catch {
		return;
	}
	await applyLevelAndNotify(previous);
};
