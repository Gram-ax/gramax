import type { WidgetsAsset } from "@ext/workspace/assets/WidgetsAsset";
import type { HomeSections } from "@ext/workspace/layout/homeLayoutTypes";
import type { WidgetPayload } from "@ext/workspace/layout/widgetDocuments";
import { withWidgetCacheLock } from "./widgetCacheLock";

/** Stamps every own widget with the content version GES Cloud stored for it. */
export const withWidgetHashes = (sections: HomeSections, hashes: Record<string, string>): HomeSections =>
	sections.map((section) => ({
		...section,
		items: section.items.map((item) =>
			item.type === "widget" && !item.shared && hashes[item.id] ? { ...item, hash: hashes[item.id] } : item,
		),
	}));

type SavedWidgets = { widgets: WidgetPayload[]; hashes: Record<string, string> };

/**
 * Caches what this client just uploaded, local attachments included, under the version GES Cloud answered for it:
 * it never downloads its own save, and the next save finds the block unchanged.
 */
export const rememberSavedWidgets = async (assets: WidgetsAsset, { widgets, hashes }: SavedWidgets): Promise<void> => {
	for (const widget of widgets) {
		const hash = hashes[widget.id];
		if (!hash) continue;
		await withWidgetCacheLock(assets, widget.id, async () => {
			if (widget.type === "html") {
				await assets.setCloudContent(widget.id, { hash, html: widget.html, resourceNames: [] });
				return;
			}
			await assets.setCloudContent(widget.id, { hash, resourceNames: Object.keys(widget.resources) });
			for (const [name, bytes] of Object.entries(widget.resources))
				await assets.setCloudResource(widget.id, hash, name, Buffer.from(bytes, "base64"));
		});
	}
};
