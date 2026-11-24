import type { WidgetError } from "@ext/workspace/layout/validation";
import { useEffect, useState } from "react";
import type { HomeWidget } from "../utils/homeLayoutTypes";
import { validateWidget } from "./validateWidget";

export const useWidgetValidation = (widget: HomeWidget): WidgetError => {
	const [contentError, setContentError] = useState<WidgetError>(null);
	useEffect(() => {
		if (widget.widget !== "content") return;
		const timer = setTimeout(() => setContentError(validateWidget(widget)), 200);
		return () => clearTimeout(timer);
	}, [widget]);
	if (widget.widget !== "content") return validateWidget(widget);
	// Saving always validates the full document synchronously; the edit hint waits for a pause in typing.
	return validateWidget({ ...widget, props: { ...widget.props, document: undefined } }) ?? contentError;
};
