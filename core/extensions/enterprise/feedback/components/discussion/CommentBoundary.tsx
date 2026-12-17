import ErrorHandler, { type ErrorHandlerProps } from "@ext/errorHandlers/client/components/ErrorHandler";
import type { ReactNode } from "react";

/** A broken comment or discussion leaves the article as it is, and goes to Bugsnag like any other render error. */
export class CommentBoundary extends ErrorHandler<ErrorHandlerProps & { fallback?: ReactNode }> {
	override renderError() {
		return this.props.fallback ?? null;
	}
}
