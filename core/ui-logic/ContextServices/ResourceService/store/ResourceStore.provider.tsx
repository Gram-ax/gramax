import Path from "@core/FileProvider/Path/Path";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import {
	createResourceStore,
	type ResourceArticle,
	type ResourceStoreState,
} from "@core-ui/ContextServices/ResourceService/store/ResourceStore";
import {
	checkLfsPointer,
	getNoParentResource,
	loadExternalData,
	loadInternalData,
	type ResourceFetchResult,
} from "@core-ui/ContextServices/ResourceService/utils/utils";
import { isExternalLink } from "@core-ui/hooks/useExternalLink";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef } from "react";
import { shallow } from "zustand/shallow";
import { useStoreWithEqualityFn } from "zustand/traditional";

type SetResource = (name: string, file: string | Buffer, path?: string, force?: boolean) => Promise<string>;

type DeleteResource = (src: string) => Promise<void>;

type RestoreResource = (src: string) => Promise<boolean>;

type ResourceData = Record<string, Buffer>;

export interface ResourceLoadOptions {
	haveParentPath?: boolean;
	signal?: AbortSignal;
}

export interface ResourceVideoStream {
	url: string;
	check: (signal: AbortSignal) => Promise<"available" | "unavailable" | "denied" | "missing">;
	setRetry: (retry?: () => Promise<void>) => void;
}

export interface ResourceServiceType {
	/** Resources are persisted by the document host instead of an article catalog. */
	isEmbedded?: boolean;
	data: ResourceData;
	id?: string;
	provider?: ArticleProviderType;
	getResource: (src: string, options?: ResourceLoadOptions) => Promise<ResourceFetchResult>;
	/** Past the cache, which keys by `src` alone and may hold another article's file of the same name. */
	loadResource: (src: string, options?: ResourceLoadOptions) => Promise<ResourceFetchResult>;
	/** Where a portal gives a video of the article to save, by byte ranges: it is never loaded whole. */
	videoDownloadUrl: (src: string) => string;
	/** A remote video that can play directly with the viewer's session. */
	videoStream?: (src: string) => ResourceVideoStream | undefined;
	setResource: SetResource;
	deleteResource: DeleteResource;
	restoreResource: RestoreResource;
	getBuffer: (src: string) => Buffer;
	clear: () => void;
	update: (src: string, buffer: Buffer) => void;
}

export const ResourceServiceContext = createContext<ResourceServiceType>({
	data: {},
	id: undefined,
	provider: undefined,
	getResource: () => Promise.resolve({}),
	loadResource: () => Promise.resolve({}),
	videoDownloadUrl: () => "",
	deleteResource: () => Promise.resolve(),
	restoreResource: () => Promise.resolve(false),
	setResource: () => Promise.resolve(""),
	getBuffer: () => Buffer.from(""),
	clear: () => {},
	update: () => {},
});

export type ResourceStoreApi = ReturnType<typeof createResourceStore>;

const ResourceStoreContext = createContext<ResourceStoreApi>(undefined);

export interface ResourceStoreProviderProps extends ResourceArticle {
	children: ReactNode;
}

type ResourceServiceProviderProps = ResourceStoreProviderProps;

const ResourceServiceProvider = ({
	children,
	id,
	provider,
	articleScope,
	articleCatalog,
}: ResourceServiceProviderProps) => {
	const apiUrlCreator = useApiUrlCreator();
	const currentCatalogName = useCatalogPropsStore((state) => state.data?.name);
	const catalogName = articleCatalog ?? currentCatalogName;

	const store = useResourceStoreContext();
	const update = useResourceStore((state) => state.update);
	const get = useResourceStore((state) => state.get);
	const clear = useResourceStore((state) => state.clear);
	const remove = useResourceStore((state) => state.remove);

	const setResource: SetResource = useCallback(
		async (name, file, path, force) => {
			const fullResourcePath = new Path([path, name]);
			const url = apiUrlCreator.setArticleResource(fullResourcePath.value, id, provider, force);

			const res = await FetchService.fetch(url, { data: file } as unknown as BodyInit, MimeTypes.text);
			if (!res.ok) return;

			const json = await res.json();

			update(json.path, typeof file === "string" ? Buffer.from(file) : file);
			return json.path;
		},
		[apiUrlCreator, update, provider, id],
	);

	const deleteResource: DeleteResource = useCallback(
		async (src: string) => {
			const url = apiUrlCreator.deleteArticleResource(src, id, provider);
			await FetchService.fetch(url);
		},
		[apiUrlCreator, provider, id],
	);

	const restoreResource: RestoreResource = useCallback(
		async (src: string) => {
			const url = apiUrlCreator.restoreArticleResource(src, id, provider);
			const res = await FetchService.fetch<{ restored: boolean }>(url);
			if (!res.ok) return false;
			const { restored } = await res.json();
			// An element that tried to load while the file was in the trash remembers "not found".
			if (restored) remove(src);
			return restored;
		},
		[apiUrlCreator, provider, id, remove],
	);

	const getBuffer = useCallback(
		(src: string): Buffer => {
			return get(src);
		},
		[get],
	);

	const loadResource = useCallback(
		(src: string, { haveParentPath = true, signal }: ResourceLoadOptions = {}): Promise<ResourceFetchResult> => {
			if (!haveParentPath) return getNoParentResource(new Path(src), apiUrlCreator, signal);
			if (isExternalLink(src).isUrl) return loadExternalData(src, signal);
			return loadInternalData({
				src,
				apiUrlCreator,
				catalogName,
				id,
				provider,
				articleScope,
				signal,
			});
		},
		[id, provider, articleScope, catalogName, apiUrlCreator],
	);

	const videoDownloadUrl = useCallback(
		(src: string) => apiUrlCreator.getVideoFile(src, catalogName, id, provider, articleScope, true).toString(),
		[id, provider, articleScope, catalogName, apiUrlCreator],
	);

	const getResource = useCallback(
		async (src: string): Promise<ResourceFetchResult> => {
			const cached = get(src);

			if (cached) {
				const lfsError = checkLfsPointer(cached, src);
				if (lfsError) return { error: lfsError };
				return { buffer: cached };
			}

			return loadResource(src);
		},
		[get, loadResource],
	);
	const value = useMemo<ResourceServiceType>(
		() => ({
			get data() {
				return store.getState().data;
			},
			id,
			provider,
			getResource,
			loadResource,
			videoDownloadUrl,
			setResource,
			deleteResource,
			restoreResource,
			getBuffer,
			clear,
			update,
		}),
		[
			store,
			id,
			provider,
			getResource,
			loadResource,
			videoDownloadUrl,
			setResource,
			deleteResource,
			restoreResource,
			getBuffer,
			clear,
			update,
		],
	);

	return <ResourceServiceContext.Provider value={value}>{children}</ResourceServiceContext.Provider>;
};

export const ResourceStoreProvider = (props: ResourceStoreProviderProps) => {
	const { children, id, provider, articleScope, articleCatalog } = props;
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	const storeRef = useRef<ResourceStoreApi>(null);
	const scopeRef = useRef({ catalogName, id, provider, articleScope, articleCatalog });

	if (storeRef.current === null) {
		storeRef.current = createResourceStore({ id, provider, articleScope, articleCatalog });
	}

	// Resource buffers are cached by path, and the store outlives navigation. A file replaced outside the app
	// while the user was in another catalog would otherwise keep showing its cached version, so drop the cache
	// whenever the catalog changes — including on the way back into it.
	useEffect(() => {
		const previousScope = scopeRef.current;
		if (
			previousScope.id === id &&
			previousScope.provider === provider &&
			previousScope.articleScope === articleScope &&
			previousScope.articleCatalog === articleCatalog &&
			previousScope.catalogName === catalogName
		)
			return;
		scopeRef.current = { catalogName, id, provider, articleScope, articleCatalog };
		storeRef.current.getState().reset({ id, provider, articleScope, articleCatalog });
	}, [id, provider, articleScope, articleCatalog, catalogName]);

	return (
		<ResourceStoreContext.Provider value={storeRef.current}>
			<ResourceServiceProvider
				articleCatalog={articleCatalog}
				articleScope={articleScope}
				id={id}
				provider={provider}
			>
				{children}
			</ResourceServiceProvider>
		</ResourceStoreContext.Provider>
	);
};

export const useResourceStore = <T,>(
	selector: (store: ResourceStoreState) => T,
	equalityFn?: ((a: T, b: T) => boolean) | "shallow",
): T => {
	const resourceStoreContext = useContext(ResourceStoreContext);

	if (!resourceStoreContext) {
		// Made for compatibility with the previous version of the context, which was called outside its context
		// Ideally, this should be investigated and fixed
		return selector({ data: undefined } as ResourceStoreState);
	}

	const actualEqualityFn = equalityFn === "shallow" ? shallow : equalityFn;

	return useStoreWithEqualityFn(resourceStoreContext, selector, actualEqualityFn);
};

export const useResourceStoreContext = () => useContext(ResourceStoreContext);

export const ExistingResourceStoreProvider = ({
	store,
	children,
}: {
	store: ResourceStoreApi;
	children: ReactNode;
}) => <ResourceStoreContext.Provider value={store}>{children}</ResourceStoreContext.Provider>;
