import sendBug from "@ext/bugsnag/logic/sendBug";
import { addEvent, Level } from "@ext/loggers/opentelemetry";

/** Parse cache entries a check found unlike a fresh parse: a parser change released without a new `PARSE_CACHE_VERSION`. */
export class ParseCacheWatchdogError extends Error {
	override name = "ParseCacheWatchdogError";
}

/** One Bugsnag event per catalog and pass; the articles go by their logic paths, their text never leaves. */
export const reportParseCacheWatchdog = (catalog: string, articles: string[]): void => {
	void sendBug(
		new ParseCacheWatchdogError("The parse cache watchdog found entries unlike a fresh parse"),
		(event) => {
			event.groupingHash = "parse-cache-watchdog";
			event.addMetadata("parseCacheWatchdog", { catalog, articles });
		},
	).catch((error) => addEvent("watchdog-report-failed", Level.Important, { error: String(error) }));
};
