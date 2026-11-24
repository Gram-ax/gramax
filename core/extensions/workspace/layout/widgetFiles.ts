import type { ContentNode } from "../WorkspaceConfig";

const WIDGET_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const WIDGET_HASH = /^[0-9a-f]{64}$/;
const RESOURCE_NAME = /^(?!\.\.?$)[^/\\<>:"|?*\p{Cc}]{1,200}$/u;
const RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?: *\.|$)/i;

/** A widget id names files on disk and in the GES config repository. */
export const isWidgetId = (id: unknown): id is string => typeof id === "string" && WIDGET_ID.test(id);

/** A GES Cloud content version (SHA-256 in hex); it names a cache folder on disk. */
export const isWidgetHash = (hash: unknown): hash is string => typeof hash === "string" && WIDGET_HASH.test(hash);

export const isWidgetResourceName = (name: unknown): name is string =>
	typeof name === "string" && RESOURCE_NAME.test(name) && !/[. ]$/.test(name) && !RESERVED_NAME.test(name);

/** The last segment of the name the editor asked for, made storable. */
export const toWidgetResourceName = (wanted: string): string => {
	let name = (wanted.split(/[\\/]/).pop() ?? "")
		.replace(/\p{Cc}/gu, "")
		.replace(/[<>:"|?*]/g, "_")
		.slice(-190)
		.replace(/[. ]+$/, "");
	if (RESERVED_NAME.test(name)) name = `_${name}`;
	return isWidgetResourceName(name) ? name : "file";
};

/** How a text block's markdown refers to its file: relative to `widgets/<id>.md`. */
export const widgetResourceSrc = (id: string, name: string) => `./${id}/${name}`;

export const widgetResourceName = (id: string, src: string): string | null => {
	const prefix = `./${id}/`;
	if (!src.startsWith(prefix)) return null;
	const name = src.slice(prefix.length);
	return isWidgetResourceName(name) ? name : null;
};

/** Files of the widget its document refers to, from any attribute: images, files, diagrams. */
export const referencedWidgetResources = (id: string, document: ContentNode): Set<string> => {
	const names = new Set<string>();
	const visit = (value: unknown): void => {
		if (typeof value === "string") {
			const name = widgetResourceName(id, value);
			if (name) names.add(name);
		} else if (Array.isArray(value)) value.forEach(visit);
		else if (value && typeof value === "object") Object.values(value).forEach(visit);
	};
	visit(document);
	return names;
};
