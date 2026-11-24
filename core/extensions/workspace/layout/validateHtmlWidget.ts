import type { HtmlWidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { parseWidgetHtml } from "./parseWidgetHtml";
import { checkSize, firstError, type WidgetError } from "./validation";

export const checkHtml = (html: unknown): WidgetError =>
	typeof html === "string" && parseWidgetHtml(html).kind !== "invalid" ? null : "html";

/** Code GES Cloud could not read stays on the server, so only the size is the saving user's. */
export const validateHtmlWidget = ({ w, h, props }: HtmlWidgetLayoutItem): WidgetError =>
	firstError(checkSize(w, h), props.html === undefined ? null : checkHtml(props.html));
