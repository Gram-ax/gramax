import t, { type TranslationKey } from "@ext/localization/locale/translate";
import type { WidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import type { WidgetKind } from "../utils/widgetMutations";

export const WIDGET_ICONS: Record<WidgetKind, string> = {
	content: "file-text",
	html: "code",
};

export const WIDGET_LABELS: Record<WidgetKind, { title: TranslationKey; hint: TranslationKey }> = {
	content: { title: "widget-content", hint: "widget-content-hint" },
	html: { title: "widget-html", hint: "widget-html-hint" },
};

export const getWidgetLabel = (widget: WidgetLayoutItem): string => {
	const title = "title" in widget.props ? widget.props.title : undefined;
	return title || t(WIDGET_LABELS[widget.widget].title);
};

export const WIDGET_KINDS: WidgetKind[] = ["html", "content"];
