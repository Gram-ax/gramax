import type { WidgetsAsset } from "@ext/workspace/assets/WidgetsAsset";

const pending = new WeakMap<WidgetsAsset, Map<string, Promise<unknown>>>();

export const withWidgetCacheLock = async <T>(assets: WidgetsAsset, id: string, write: () => Promise<T>): Promise<T> => {
	let widgets = pending.get(assets);
	if (!widgets) {
		widgets = new Map();
		pending.set(assets, widgets);
	}
	const previous = widgets.get(id);
	const current = (previous ?? Promise.resolve()).catch(() => {}).then(write);
	widgets.set(id, current);
	try {
		return await current;
	} finally {
		if (widgets.get(id) === current) widgets.delete(id);
	}
};
