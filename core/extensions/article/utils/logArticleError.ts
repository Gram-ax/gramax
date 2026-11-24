import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type { ParsePosition } from "@ext/markdown/core/Parser/Error/ParsePosition";

type ArticleError = Error & {
	type?: string;
	props?: { reason?: string; path?: string; position?: ParsePosition };
};

/** The desktop log keeps only spans, so the parser's own words reach it only through this event. */
const logArticleError = (error: unknown, path: string) => {
	const e = error as ArticleError;
	const cause = e?.cause instanceof Error ? e.cause : e;

	addEvent("article-error", Level.Commands, {
		path,
		file: e?.props?.path,
		type: e?.type ?? e?.name,
		reason: e?.props?.reason ?? cause?.message ?? String(error),
		bodyLine: e?.props?.position?.line,
		lineOrigin: e?.props?.position?.origin,
		stack: cause?.stack,
	});
};

export default logArticleError;
