import { isAllowedSize } from "./widgetSizes";

export const MAX_TITLE = 200;
export const MAX_URL = 2048;
export const MAX_WIDGETS = 100;
export const MAX_WIDGETS_SIZE = 10_000_000;
export const MAX_WIDGET_DOCUMENTS_SIZE = 12_000_000;
export const MAX_WIDGET_HTML_SIZE = 100_000;

/** `null` — the widget is valid, otherwise a short error code. */
export type WidgetError = string | null;

export const checkSize = (w: number, h: number): WidgetError => (isAllowedSize(w, h) ? null : "size");

export const checkLength = (value: unknown, max: number, code: string): WidgetError =>
	typeof value === "string" && value.length <= max ? null : code;

export const checkTitle = (title: unknown): WidgetError =>
	title === undefined ? null : checkLength(title, MAX_TITLE, "title");

const hasScheme = (url: string, schemes: string[]) => {
	try {
		return schemes.includes(new URL(url).protocol);
	} catch {
		return false;
	}
};

/** Empty, an inner path, or an address with a safe scheme. */
export const checkLinkUrl = (url: unknown): WidgetError => {
	if (typeof url !== "string" || url.length > MAX_URL) return "url";
	if (url === "") return null;
	if (url.startsWith("/") && !url.startsWith("//")) return null;
	return hasScheme(url, ["https:", "http:", "tg:", "mailto:"]) ? null : "url";
};

export const firstError = (...errors: WidgetError[]): WidgetError => errors.find((error) => error !== null) ?? null;
