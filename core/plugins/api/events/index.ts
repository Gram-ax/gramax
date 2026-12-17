import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";
import type {
	BranchBeforeCheckoutPayload,
	PluginEventMap,
	PluginEventName,
	SearchClickPayload,
	SearchResultsPayload,
	SearchStartPayload,
} from "@gramax/sdk/events";
import { ServiceKey } from "@plugins/core/ServiceKey";
import { getPluginIsReady } from "@plugins/store";
import { PluginStore } from "@plugins/store/PluginStore";
import type React from "react";
import { useEffect, useRef } from "react";
import type { GramaxData } from "../../../../apps/web/src/Gramax";

type EventPayload<E extends PluginEventName> = Parameters<PluginEventMap[E]>[0];

type EventInputMap = {
	"app:open": GramaxData;
	"app:close": undefined;
	"article:open": ArticlePageData;
	"article:close": undefined;
	"git:branch:before-checkout": BranchBeforeCheckoutPayload;
	"search:start": SearchStartPayload;
	"search:click": SearchClickPayload;
	"search:results": SearchResultsPayload;
};

type EventInput<E extends PluginEventName> = EventInputMap[E];

export const PLUGINS_READY_TIMEOUT_MS = 30_000;

export const waitForPluginsReady = async (): Promise<void> => {
	const state = PluginStore.getState();
	if (state.pluginsReady) return;

	await new Promise<void>((resolve, reject) => {
		const finish = (callback: () => void) => {
			clearTimeout(timeout);
			unsubscribe();
			callback();
		};
		const unsubscribe = PluginStore.subscribe((nextState) => {
			if (nextState.pluginsReady) {
				finish(resolve);
			} else if (!nextState.isLoading) {
				finish(() => reject(new Error("Plugins failed to load")));
			}
		});
		const timeout = setTimeout(
			() => finish(() => reject(new Error("Plugins load timeout"))),
			PLUGINS_READY_TIMEOUT_MS,
		);
	});
};

export const emitPluginEvent = async <E extends PluginEventName>(
	event: E,
	payload?: EventPayload<E>,
	// biome-ignore lint/suspicious/noConfusingVoidType: for compatibility with old event interface
): Promise<void | boolean> => {
	const state = PluginStore.getState();
	if (!state.pluginsReady || !state.manager) return;
	const events = state.manager.container.get(ServiceKey.Events);
	return events.emit(event, payload);
};

type EventHandler<TInput = void, TPayload = void> = {
	setup: (
		emit: (payload?: TPayload) => void,
		input?: TInput,
		firedRef?: React.MutableRefObject<boolean>,
	) => undefined | (() => void);
};

type EventHandlers = {
	[K in PluginEventName]: EventHandler<EventInput<K>, EventPayload<K>>;
};

// The only place that decides parentArticle: plugins get it ready in app:open and article:open.
const findParentArticleTitle = (itemLinks: ItemLink[], parentTitle: string): string | undefined => {
	for (const link of itemLinks) {
		if (link.isCurrentLink) return parentTitle;
		const items = (link as CategoryLink).items;
		if (!items) continue;
		const found = findParentArticleTitle(items, link.title);
		if (found !== undefined) return found;
	}
};

const articlePathInCatalog = (catalog: string | undefined, logicPath: string | undefined): string | undefined =>
	catalog && logicPath?.startsWith(`${catalog}/`) ? logicPath.slice(catalog.length + 1) : undefined;

export const buildArticleOpenPayload = (articleData: ArticlePageData): EventPayload<"article:open"> => ({
	context: {
		catalogName: articleData.catalogProps?.title,
		catalog: articleData.catalogProps?.name,
		articlePath: articlePathInCatalog(articleData.catalogProps?.name, articleData.articleProps?.logicPath),
		parentArticle: findParentArticleTitle(articleData.itemLinks ?? [], "") ?? "",
		articleName: articleData.articleProps?.title,
		path: articleData.articleProps?.pathname,
		errorCode: articleData.articleProps?.errorCode,
		fileName: articleData.articleProps?.fileName,
	},
});

export const buildAppOpenPayload = (rawData: GramaxData): EventPayload<"app:open"> => {
	const page = rawData.data as Partial<ArticlePageData> | undefined;
	return {
		data: rawData.data,
		context: rawData.context,
		path: rawData.path,
		parentArticle: page?.itemLinks ? findParentArticleTitle(page.itemLinks, "") : undefined,
		catalog: page?.catalogProps?.name,
		articlePath: articlePathInCatalog(page?.catalogProps?.name, page?.articleProps?.logicPath),
	};
};

const eventHandlers: Partial<EventHandlers> = {
	"app:open": {
		setup: (emit, rawData, firedRef) => {
			if (!rawData || firedRef?.current) return;

			const payload = buildAppOpenPayload(rawData);

			const checkAndEmit = () => {
				if (getPluginIsReady() && !firedRef.current) {
					firedRef.current = true;
					emit(payload);
					return true;
				}
				return false;
			};

			if (checkAndEmit()) return;

			const unsubscribe = PluginStore.subscribe(() => {
				if (checkAndEmit()) unsubscribe();
			});
			return unsubscribe;
		},
	},
	"app:close": {
		setup: (emit) => {
			const handleBeforeUnload = () => emit();
			window.addEventListener("beforeunload", handleBeforeUnload);
			return () => window.removeEventListener("beforeunload", handleBeforeUnload);
		},
	},
	"article:open": {
		setup: (emit, rawData, firedRef) => {
			if (rawData === undefined) return () => {};

			firedRef.current = false;

			const payload = buildArticleOpenPayload(rawData);

			if (getPluginIsReady()) {
				firedRef.current = true;
				emit(payload);
				return;
			}

			const unsubscribe = PluginStore.subscribe(() => {
				if (getPluginIsReady() && !firedRef.current) {
					firedRef.current = true;
					emit(payload);
					unsubscribe();
				}
			});
			return unsubscribe;
		},
	},
	"article:close": {
		setup: () => () => {},
	},
};

export const usePluginEvent = <E extends PluginEventName>(
	event: E,
	input?: EventInput<E> extends void ? never : EventInput<E>,
) => {
	const handler = eventHandlers[event];
	const firedRef = useRef(false);

	useEffect(() => {
		if (!handler) return;
		const emit = (p: EventPayload<E>) => void emitPluginEvent(event, p);
		return handler?.setup(emit, input, firedRef);
	}, [event, input, handler]);
};
