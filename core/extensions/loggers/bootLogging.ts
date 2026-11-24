import { bootLogLevel } from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import { applyLogLevel } from "@ext/loggers/opentelemetry/logLevel";
import { registerOtel } from "@ext/loggers/opentelemetry/registerOtel";
import { Level } from "@ext/loggers/opentelemetry/span";

/** Runs `applyLogLevel` even when off: Rust outlives the webview and must be told to stop recording. */
export const bootLogging = async (): Promise<void> => {
	const level = bootLogLevel();
	if (level !== Level.Off) await registerOtel();
	await applyLogLevel(level);
};

export default bootLogging;
