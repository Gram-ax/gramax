import type { WidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { validateContentWidget } from "./validateContentWidget";
import { validateHtmlWidget } from "./validateHtmlWidget";
import type { WidgetError } from "./validation";

export const validateWidget = (widget: WidgetLayoutItem): WidgetError => {
	switch (widget.widget) {
		case "content":
			return validateContentWidget(widget);
		case "html":
			return validateHtmlWidget(widget);
		default:
			return "widget";
	}
};
