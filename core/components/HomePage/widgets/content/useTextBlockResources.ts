import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { ResourceNotFoundError, WidgetResourceUnavailableError } from "@core-ui/ContextServices/ResourceService/errors";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { createResourceStore } from "@core-ui/ContextServices/ResourceService/store/ResourceStore";
import { loadExternalData } from "@core-ui/ContextServices/ResourceService/utils/utils";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { isExternalLink } from "@core-ui/hooks/useExternalLink";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { widgetRequest } from "@ext/enterprise-cloud/widgetRequests";
import { videoMime } from "@ext/markdown/elements/video/logic/videoFormats";
import { canUseWidgetResources } from "@ext/workspace/layout/canUseWidgetResources";
import { widgetResourceName } from "@ext/workspace/layout/widgetFiles";
import { useLayoutEffect, useMemo, useRef } from "react";
import { useHomepageLayoutStore } from "../../store/homepageLayoutStore";
import { clearWidgetAttachmentFailures, setWidgetAttachmentFailure } from "./widgetAttachmentStatus";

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
	const workspace = WorkspaceService.current();
	const workspacePath = workspace?.path;
	const isCloudWorkspace = Boolean(workspace?.enterpriseCloud?.url);
	const allowResources = canUseWidgetResources(workspace);
	const gesUrl = !isCloudWorkspace ? workspace?.enterprise?.gesUrl : undefined;
	const sharedResources = workspace?.enterprise?.widgetResourceVersions?.[id];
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
	}, [id, workspacePath, legacyResources, sharedResources]);
	useLayoutEffect(() => {
		activeStores.add(store);
		return () => {
			activeStores.delete(store);
			clearWidgetAttachmentFailures(store);
		};
	}, [store]);
	const service = useMemo<ResourceServiceType>(() => {
		const pendingUploads = new Set<string>();
		const resourceUrl = (src: string) => {
			const name = widgetResourceName(id, src);
			return name ? api.getHomeWidgetResource(workspacePath, id, name) : null;
		};
		const sharedResourceUrl = (src: string) => {
			const name = widgetResourceName(id, src);
			if (gesUrl && name && !pendingUploads.has(src) && sharedResources && Object.hasOwn(sharedResources, name))
				return new EnterpriseApi(gesUrl).widgetResourceUrl(id, name);
		};
		const loadResource: ResourceServiceType["loadResource"] = async (src, { signal } = {}) => {
			if (legacyResources && Object.hasOwn(legacyResources, src))
				return { buffer: store.getState().get(src) ?? Buffer.from(legacy.current[src], "base64") };
			if (isExternalLink(src).isUrl) return loadExternalData(src, signal);
			const name = widgetResourceName(id, src);
			if (!name) return { error: new ResourceNotFoundError(src) };
			const url = api.getHomeWidgetResource(workspacePath, id, name);
			const read = async (requestSignal: AbortSignal) => {
				const response = await FetchService.fetch(
					url,
					undefined,
					MimeTypes.text,
					Method.POST,
					!isCloudWorkspace && !gesUrl,
					undefined,
					requestSignal,
				);
				if (!response.ok) {
					const unavailable = gesUrl && (response.status === 0 || response.status >= 500);
					return {
						error: unavailable ? new WidgetResourceUnavailableError(src) : new ResourceNotFoundError(src),
					};
				}
				return { buffer: await response.buffer() };
			};
			if (!gesUrl) return isCloudWorkspace ? widgetRequest(read, signal) : read(signal);

			const result = await widgetRequest(read, signal).catch((error: unknown) => {
				if (signal?.aborted) throw error;
				return { error: new WidgetResourceUnavailableError(src) };
			});
			if (!signal?.aborted && activeStores.has(store)) {
				const retry = async () => {
					if (!activeStores.has(store)) return;
					const version = store.getState().cacheVersion;
					const { buffer } = await loadResource(src);
					if (buffer?.length && activeStores.has(store) && store.getState().cacheVersion === version)
						store.getState().update(src, buffer);
				};
				setWidgetAttachmentFailure(
					store,
					workspacePath,
					src,
					result.error instanceof WidgetResourceUnavailableError ? retry : undefined,
				);
			}
			return result;
		};
		return {
			isEmbedded: true,
			get data() {
				return store.getState().data;
			},
			getResource: async (src, options) => {
				const buffer = store.getState().get(src);
				if (buffer) return { buffer };
				const version = store.getState().cacheVersion;
				const result = await loadResource(src, options);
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
				return sharedResourceUrl(src) ?? resourceUrl(src)?.toString() ?? "";
			},
			videoStream: (src) => {
				if (legacyResources && Object.hasOwn(legacyResources, src)) return;
				const url = sharedResourceUrl(src);
				if (!url) return;
				const retryKey = Symbol();
				return {
					url,
					check: (signal) =>
						widgetRequest(async (requestSignal) => {
							const response = await fetch(url, {
								credentials: "include",
								headers: { Range: "bytes=0-0" },
								signal: requestSignal,
							});
							await response.body?.cancel().catch(() => undefined);
							if (response.status === 401 || response.status === 403) return "denied";
							if (response.status === 404) return "missing";
							return response.ok ? "available" : "unavailable";
						}, signal).catch(() => "unavailable"),
					setRetry: (retry) => {
						if (activeStores.has(store)) setWidgetAttachmentFailure(store, workspacePath, retryKey, retry);
					},
				};
			},
			setResource: async (name, data, _path, force) => {
				if (!allowResources) throw new Error("widget-resources-disabled");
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
				pendingUploads.add(src);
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
	}, [api, workspacePath, id, store, legacyResources, isCloudWorkspace, allowResources, gesUrl, sharedResources]);
	return { service, store, allowResources };
};
