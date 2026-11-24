import type { Event } from "@bugsnag/js";
import {
	LfsPointerError,
	ResourceEmptyError,
	ResourceLoadError,
	ResourceNotFoundError,
} from "@core-ui/ContextServices/ResourceService/errors";
import sendBug from "@ext/bugsnag/logic/sendBug";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import { traced } from "@ext/loggers/opentelemetry";

export class ExpectedDiagramError extends DefaultError {}

/** A library's own exception text means nothing to the author; the original stays the cause, and that is what is reported. */
export class UnexpectedDiagramError extends DefaultError {
	constructor(cause: Error) {
		super(t("diagram.error.unexpected"), cause);
	}
}

export const toAuthorFacingError = <E>(error: E): E | UnexpectedDiagramError =>
	error instanceof Error && !(error instanceof DefaultError) ? new UnexpectedDiagramError(error) : error;

export const isDiagramNetworkError = (error: unknown): error is Error =>
	error instanceof Error &&
	(error.name === "AbortError" ||
		/^(Failed to fetch|fetch failed|Load failed|NetworkError when attempting to fetch resource\.?)$/i.test(
			error.message,
		) ||
		/^(error loading dynamically imported module|Failed to fetch dynamically imported module|Importing a module script failed)/i.test(
			error.message,
		));

interface DiagramErrorContext {
	type: string;
	phase: string;
}

const reportedErrors = new WeakSet<object>();
const reportedKeys = new Map<string, number>();
const REPORT_WINDOW_MS = 60_000;
const MAX_REPORTED_KEYS = 500;

const isRecentDuplicate = (exception: Error, context: DiagramErrorContext): boolean => {
	const key = JSON.stringify([context.type, context.phase, exception.name, exception.message]);
	const now = Date.now();
	const previous = reportedKeys.get(key);
	reportedKeys.delete(key);
	if (previous !== undefined && now - previous < REPORT_WINDOW_MS) {
		reportedKeys.set(key, previous);
		return true;
	}
	if (reportedKeys.size >= MAX_REPORTED_KEYS) reportedKeys.delete(reportedKeys.keys().next().value);
	reportedKeys.set(key, now);
	return false;
};

export const isExpectedDiagramError = (error: unknown): boolean =>
	isDiagramNetworkError(error) ||
	error instanceof ExpectedDiagramError ||
	error instanceof ResourceNotFoundError ||
	error instanceof ResourceEmptyError ||
	error instanceof LfsPointerError ||
	(error instanceof ResourceLoadError && (!error.cause || isDiagramNetworkError(error.cause)));

export const reportDiagramError = (
	error: unknown,
	context: DiagramErrorContext,
	addMetadata?: (event: Event) => void,
): void => {
	if (isExpectedDiagramError(error)) return;
	if (error !== null && typeof error === "object") {
		if (reportedErrors.has(error)) return;
		reportedErrors.add(error);
	}

	// DefaultError is ignored by Bugsnag globally; only the explicit expected cases above may be discarded here.
	let original = error;
	const causes = new Set<Error>();
	while (original instanceof DefaultError && original.cause instanceof Error && !causes.has(original)) {
		causes.add(original);
		original = original.cause;
	}
	const exception =
		original instanceof Error && !(original instanceof DefaultError)
			? original
			: new Error(original instanceof Error ? original.message : String(original), { cause: original });
	if (exception !== error) {
		if (reportedErrors.has(exception)) return;
		reportedErrors.add(exception);
	}
	if (isRecentDuplicate(exception, context)) return;

	try {
		traced("diagram-render-error", { args: [context], omitResult: true }, () => {
			throw exception;
		});
	} catch {
		// A thrown exception materializes the error span even when the capture-level filter suppressed it.
	}
	void Promise.resolve(
		sendBug(exception, (event) => {
			addMetadata?.(event);
			event.addMetadata("diagram", context);
		}),
	).catch(() => undefined);
};
