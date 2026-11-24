import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { ResourceNotFoundError } from "@core-ui/ContextServices/ResourceService/errors";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { createResourceStore } from "@core-ui/ContextServices/ResourceService/store/ResourceStore";
import { loadExternalData } from "@core-ui/ContextServices/ResourceService/utils/utils";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { isExternalLink } from "@core-ui/hooks/useExternalLink";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { widgetRequest } from "@ext/enterprise-cloud/widgetRequests";
import { videoMime } from "@ext/markdown/elements/video/logic/videoFormats";
import { widgetResourceName } from "@ext/workspace/layout/widgetFiles";
import { useLayoutEffect, useMemo, useRef } from "react";
import { useHomepageLayoutStore } from "../../store/homepageLayoutStore";

const activeStores = new Set<ReturnType<typeof createResourceStore>>();
export const clearTextBlockResources = () => {
	for (const store of activeStores) store.getState().clear();
};

export const useTextBlockResources = (
	id: string,
	legacyResources?: Record<string, string>,
	onLegacyOverwrite?: (resources: Record<string, string>) => void,
) => {
	const api = useApiUrlCreator();
	const workspacePath = WorkspaceService.current()?.path;
	const isCloudWorkspace = Boolean(WorkspaceService.current()?.enterpriseCloud?.url);
	const legacy = useRef(legacyResources);
	const overwrite = useRef(onLegacyOverwrite);
	useLayoutEffect(() => {
		overwrite.current = onLegacyOverwrite;
	});
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset pending legacy edits when the widget or workspace changes, even if the same legacy map is reused
	useLayoutEffect(() => {
		legacy.current = legacyResources;
	}, [id, workspacePath, legacyResources]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: another widget or workspace starts with an empty store
	const store = useMemo(() => {
		const resources = createResourceStore({});
		for (const [src, bytes] of Object.entries(legacyResources ?? {}))
			resources.getState().update(src, Buffer.from(bytes, "base64"));
		return resources;
	}, [id, workspacePath, legacyResources]);
	useLayoutEffect(() => {
		activeStores.add(store);
		return () => {
			activeStores.delete(store);
		};
	}, [store]);
	const service = useMemo<ResourceServiceType>(() => {
		const resourceUrl = (src: string) => {
			const name = widgetResourceName(id, src);
			return name ? api.getHomeWidgetResource(workspacePath, id, name) : null;
		};
		const loadResource: ResourceServiceType["loadResource"] = async (src, { signal } = {}) => {
			if (legacyResources && Object.hasOwn(legacyResources, src))
				return { buffer: store.getState().get(src) ?? Buffer.from(legacy.current[src], "base64") };
			if (isExternalLink(src).isUrl) return loadExternalData(src, signal);
			const url = resourceUrl(src);
			if (!url) return { error: new ResourceNotFoundError(src) };
			const read = async (requestSignal: AbortSignal) => {
				const response = await FetchService.fetch(
					url,
					undefined,
					MimeTypes.text,
					Method.POST,
					!isCloudWorkspace,
					undefined,
					requestSignal,
				);
				if (!response.ok) return { error: new ResourceNotFoundError(src) };
				return { buffer: await response.buffer() };
			};
			return isCloudWorkspace ? widgetRequest(read, signal) : read(signal);
		};
		return {
			isEmbedded: true,
			get data() {
				return store.getState().data;
			},
			getResource: async (src) => {
				const buffer = store.getState().get(src);
				if (buffer) return { buffer };
				const version = store.getState().cacheVersion;
				const result = await loadResource(src);
				if (result.buffer && store.getState().cacheVersion === version)
					store.getState().update(src, result.buffer);
				return result;
			},
			loadResource,
			videoDownloadUrl: (src) => {
				if (legacyResources && Object.hasOwn(legacyResources, src)) {
					const mime = videoMime(src.split(".").pop()?.toLowerCase());
					return `data:${mime};base64,${legacy.current[src]}`;
				}
				return resourceUrl(src)?.toString() ?? "";
			},
			setResource: async (name, data, _path, force) => {
				const session = useHomepageLayoutStore.getState().editSession;
				if (force && overwrite.current && legacyResources && Object.hasOwn(legacyResources, name)) {
					const buffer = typeof data === "string" ? Buffer.from(data) : data;
					legacy.current = { ...legacy.current, [name]: buffer.toString("base64") };
					overwrite.current(legacy.current);
					store.getState().update(name, buffer);
					return name;
				}
				const response = await FetchService.fetch(
					api.setHomeWidgetResource(workspacePath, id, name, Boolean(force)),
					{ data } as unknown as BodyInit,
				);
				if (!response.ok) throw new Error("Failed to save widget resource");
				const src = await response.text();
				store.getState().update(src, typeof data === "string" ? Buffer.from(data) : data);
				if (force) useHomepageLayoutStore.getState().markWidgetResourceOverwritten(id, workspacePath, session);
				return src;
			},
			// Retain files for undo; saving the layout prunes unused attachments.
			deleteResource: async () => {},
			restoreResource: async () => false,
			getBuffer: (src) => store.getState().get(src),
			clear: () => store.getState().clear(),
			update: (src, buffer) => store.getState().update(src, buffer),
		};
	}, [api, workspacePath, id, store, legacyResources, isCloudWorkspace]);
	return { service, store };
};
