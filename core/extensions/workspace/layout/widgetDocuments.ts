import { MAX_WIDGET_DOCUMENTS_SIZE, MAX_WIDGETS } from "./validation";
import { isWidgetId, isWidgetResourceName } from "./widgetFiles";

/** Wire format only. Markdown and attachment bytes are stored as separate files. */
export type WidgetDocument = { id: string; markdown: string; resources: Record<string, string> };
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const contentWidgetIds = (items: readonly unknown[]): string[] =>
	items.flatMap((value) => {
		const item = value as { type?: string; widget?: string; id?: string; items?: unknown[] };
		if (item.type === "section" && Array.isArray(item.items)) return contentWidgetIds(item.items);
		return item.type === "widget" && item.widget === "content" ? [item.id] : [];
	});

/** Stable across filesystem enumeration and JSON property order on either end. */
export const widgetDocumentsHashInput = (documents: WidgetDocument[]): string =>
	JSON.stringify(
		[...documents]
			.sort((a, b) => compare(a.id, b.id))
			.map(({ id, markdown, resources }) => [
				id,
				markdown,
				Object.entries(resources).sort(([a], [b]) => compare(a, b)),
			]),
	);

/** One own widget's content as GES Cloud receives it; the layout only refers to it. */
export type WidgetPayload = ({ type: "content" } & WidgetDocument) | { type: "html"; id: string; html: string };

export const validWidgetDocument = (value: unknown): value is WidgetDocument => {
	if (!value || typeof value !== "object") return false;
	const doc = value as WidgetDocument;
	if (
		!isWidgetId(doc.id) ||
		typeof doc.markdown !== "string" ||
		!doc.resources ||
		typeof doc.resources !== "object" ||
		Array.isArray(doc.resources)
	)
		return false;
	const names = Object.keys(doc.resources).map((name) => name.toLowerCase());
	if (new Set(names).size !== names.length) return false;
	return Object.entries(doc.resources).every(
		([name, bytes]) =>
			isWidgetResourceName(name) &&
			typeof bytes === "string" &&
			/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(bytes),
	);
};

export const validWidgetDocuments = (value: unknown, items: readonly unknown[]): value is WidgetDocument[] => {
	if (!Array.isArray(value) || value.length > MAX_WIDGETS || JSON.stringify(value).length > MAX_WIDGET_DOCUMENTS_SIZE)
		return false;
	const allowed = new Set(contentWidgetIds(items));
	const seen = new Set<string>();
	return value.every((doc) => {
		if (!validWidgetDocument(doc) || !allowed.has(doc.id) || seen.has(doc.id)) return false;
		seen.add(doc.id);
		return true;
	});
};
