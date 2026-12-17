import { DEFAULT_TELEMETRY_URL, getConfig } from "@app/config/AppConfig";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import PageDataContext from "@core-ui/ContextServices/PageDataContext";
import getDiagnosticsSessionId from "@ext/loggers/diagnostics/logic/sessionId";
import { Level, traced } from "@ext/loggers/opentelemetry";
import type { LogScope } from "@ext/loggers/opentelemetry/exporters/indexed-db";
import { readLogFiles } from "@ext/loggers/opentelemetry/exportLogs";
import { sanitizeLogLine } from "@ext/loggers/redactSecrets";

/** The run that crashed is not the one the reader sends from, and they may not report it the same day. */
export const DIAGNOSTICS_LOG_SCOPE: LogScope = "7d";

/**
 * An enterprise install keeps its logs inside its own network: without an address of its own there is nowhere to send.
 * So does a place that cannot tell it is not one: outside the page context no address is the safe answer.
 */
export const useDiagnosticsReceiverUrl = (): string | null => {
	const conf = PageDataContext.value?.conf;
	return getConfig().telemetryUrl ?? (conf && !conf.enterprise?.gesUrl ? DEFAULT_TELEMETRY_URL : null);
};

export const buildDiagnosticsArchive = async (sessionId: string): Promise<Uint8Array> => {
	await globalThis?.otel?.bufferedSpanProcessor?.forceFlush();

	const JSZip = (await import("jszip")).default;
	const zip = new JSZip();
	for (const [name, text] of await readLogFiles(DIAGNOSTICS_LOG_SCOPE))
		zip.file(`logs/${name}`, text.split("\n").map(sanitizeLogLine).join("\n"));
	zip.file(
		"env.json",
		JSON.stringify({
			platform: getExecutingEnvironment(),
			sessionId,
			userAgent: navigator.userAgent,
			version: getConfig().buildVersion,
		}),
	);

	return zip.generateAsync({ compression: "DEFLATE", compressionOptions: { level: 6 }, type: "uint8array" });
};

/** A receiver that takes the connection and never answers would leave the reader waiting with only Cancel. */
export const UPLOAD_TIMEOUT_MS = 2 * 60 * 1000;

/** The code to name to support, or `null` when the receiver did not take the logs: the reader saves a file instead. */
export const uploadDiagnostics = (receiverUrl: string): Promise<string | null> =>
	traced("diagnostics-upload", { level: Level.Commands }, async () => {
		const sessionId = getDiagnosticsSessionId();
		const archive = await buildDiagnosticsArchive(sessionId);

		try {
			const response = await fetch(`${receiverUrl}/upload`, {
				body: archive,
				headers: { "Content-Type": "application/zip", "X-Session-Id": sessionId },
				method: "POST",
				signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
			});
			return response.ok ? sessionId : null;
		} catch {
			return null;
		}
	});

export default uploadDiagnostics;
