export const scrollHomeToWidget = (container: HTMLElement, widgetId: string) => {
	const target = container.querySelector<HTMLElement>(`[data-widget-id="${CSS.escape(widgetId)}"]`);
	if (!target) return;
	const containerRect = container.getBoundingClientRect();
	const targetRect = target.getBoundingClientRect();
	container.scrollTo({ top: container.scrollTop + targetRect.top - containerRect.top, behavior: "smooth" });
};

let requestedWidgetId: string | null = null;

/** The grid of a just-added widget may still be loading, so its card asks for the scroll once it is drawn. */
export const requestWidgetReveal = (widgetId: string) => {
	requestedWidgetId = widgetId;
};

export const revealIfRequested = (container: HTMLElement, widgetId: string) => {
	if (requestedWidgetId !== widgetId) return;
	requestedWidgetId = null;
	scrollHomeToWidget(container, widgetId);
};
