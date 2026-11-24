export type DiagramErrorCause = string | (Error & { cause?: unknown }) | undefined;

// WebKit leaves the message out of `stack`, and a parse error names its line only in the message.
const withMessage = (cause: Error) =>
	!cause.message || cause.stack.includes(cause.message) ? cause.stack : `${cause.message}\n\n${cause.stack}`;

// A string cause crossed a boundary as text.
const diagramErrorStack = (cause: DiagramErrorCause): string | undefined => {
	if (typeof cause === "string") return cause;
	if (typeof cause?.stack === "string") return withMessage(cause);
	if (typeof cause?.cause === "string") return cause.cause;
};

export default diagramErrorStack;
