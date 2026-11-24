import t from "@ext/localization/locale/translate";
import { ExpectedDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";

export type BpmnRenderErrorCode = "dom-unavailable" | "invalid-syntax" | "no-content";

export default class BpmnRenderError extends ExpectedDiagramError {
	constructor(
		readonly code: BpmnRenderErrorCode,
		message: string,
		cause?: Error,
	) {
		super(message, cause);
	}
}

export const classifyBpmnError = (error: unknown): unknown => {
	if (
		error instanceof Error &&
		/^(no diagram to display$|unparsable content[\s\S]*detected|failed to parse document as|unexpected end of file|missing start tag|unclosed tag|unexpected close tag)/i.test(
			error.message,
		)
	)
		return new BpmnRenderError("invalid-syntax", t("diagram.error.invalid-syntax"), error);
	return error;
};

export const isBpmnEnvironmentFailure = (error: unknown): boolean =>
	error instanceof BpmnRenderError && error.code === "dom-unavailable";
