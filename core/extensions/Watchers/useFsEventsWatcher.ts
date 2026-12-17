import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import { useRouter } from "@core/Api/useRouter";
import type { ClientItemRef } from "@core/SitePresenter/SitePresenter";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { clientCache } from "@core-ui/cache/ClientCache";
import { useApiEvent } from "@core-ui/hooks/useApi";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useItemLinksStore } from "@core-ui/stores/ItemLinksStore/ItemLinksStore.provider";
import isSameItemRef from "@core-ui/utils/isSameItemRef";
import { getRenameInFlight } from "@core-ui/utils/renameInFlight";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import type { FsEventDto, FsEventPayload } from "@ext/Watchers/FsEvent";
import FsEventsBatcher from "@ext/Watchers/FsEventsBatcher";
import FsEventsBatchLog from "@ext/Watchers/FsEventsBatchLog";
import { shouldPauseFsEventsForCommand } from "@ext/Watchers/fsEventPause";
import { getCurrentWatcherId } from "@ext/workspace/workspaceWatcher";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useEffect, useRef, useState } from "react";

type FsHandleResult = {
	changedArticles: string[];
	navChanged: boolean;
	itemLinks: ItemLink[] | null;
	currentArticleRedirectTo: string | null;
	modifiedArticleProps?: { ref: ClientItemRef; props: Partial<ItemLink> }[];
	otherCatalogsChanged?: boolean;
};

const BATCH_SPAN = { level: Level.Important, omitArgs: true, omitResult: true };

const logDropped = (reason: string, events: number) =>
	addEvent("dropped", Level.Important, { reason, "fs.events": events });

const logDiscardedOnStop = (discarded: number, batchLog: FsEventsBatchLog) => {
	const batch = batchLog.takeBatch();
	if (!discarded) return;
	traced("fs-events-stop", BATCH_SPAN, () =>
		addEvent("dropped", Level.Important, { ...batch, reason: "watcher-stopped", "fs.events": discarded }),
	);
};
// The router is a snapshot of the last render; an address the app has just pushed is only in `location` yet.
const currentAddress = () => window.location.pathname;

const useFsEventsWatcher = (): void => {
	const { isTauri } = usePlatform();
	const workspacePath = PageDataContextService.value?.workspace?.current;
	const apiUrlCreator = useApiUrlCreator();

	const router = useRouter();
	const currentArticle = useArticlePropsStore((state) => state?.data?.ref);
	const catalogName = useCatalogPropsStore((state) => state?.data?.name);
	const setItemLinks = useItemLinksStore((state) => state?.setItemLinks);
	const patchItemProps = useItemLinksStore((state) => state?.patchItemProps);

	const articleRef = useRef(currentArticle);
	articleRef.current = currentArticle;
	// Where the open article was shown. The app may already be on another address while that article still loads.
	const shownArticleAddressRef = useRef<string>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-read for every newly opened article
	useEffect(() => {
		shownArticleAddressRef.current = currentAddress();
	}, [currentArticle?.path, currentArticle?.storageId]);
	const apiUrlCreatorRef = useRef(apiUrlCreator);
	apiUrlCreatorRef.current = apiUrlCreator;
	const catalogNameRef = useRef(catalogName);
	catalogNameRef.current = catalogName;
	const setItemLinksRef = useRef(setItemLinks);
	setItemLinksRef.current = setItemLinks;
	const patchItemPropsRef = useRef(patchItemProps);
	patchItemPropsRef.current = patchItemProps;
	const routerRef = useRef(router);
	routerRef.current = router;
	const fsEventsPauseCountRef = useRef(0);
	const batcherRef = useRef<FsEventsBatcher<FsEventDto>>();
	const [batchLog] = useState(() => new FsEventsBatchLog());

	useApiEvent("on-will-command", ({ command }) => {
		if (!shouldPauseFsEventsForCommand(command)) return;
		fsEventsPauseCountRef.current += 1;
		batchLog.pauseStarted(command);
	});

	useApiEvent("on-settled-command", ({ command }) => {
		if (shouldPauseFsEventsForCommand(command)) {
			fsEventsPauseCountRef.current = Math.max(0, fsEventsPauseCountRef.current - 1);
			batchLog.pauseSettled(command);
		}
		if (batcherRef.current?.canFlush()) void batcherRef.current?.flushNow();
	});

	useEffect(() => {
		if (!isTauri || !workspacePath) return;

		let unlisten: (() => void) | undefined;
		let stopped = false;

		const fetchResult = async (
			events: FsEventDto[],
			currentPath: string | undefined,
			redirectOnly?: true,
		): Promise<FsHandleResult | null> => {
			const creator = apiUrlCreatorRef.current;
			if (!creator) {
				logDropped("no-api-url-creator", events.length);
				return null;
			}

			try {
				const res = await FetchService.fetch<FsHandleResult>(
					creator.handleFsEvents(),
					JSON.stringify({
						events,
						currentPath,
						catalogName: catalogNameRef.current,
						redirectOnly,
					}),
					MimeTypes.json,
				);
				if (!res.ok) {
					logDropped(`http-${res.status}`, events.length);
					return null;
				}
				const result = (await res.json?.()) as FsHandleResult | null;
				if (!result) logDropped("empty-response", events.length);
				return result;
			} catch (e) {
				// The batcher has already taken these events off its queue: nothing retries them.
				logDropped("flush-error", events.length);
				throw e;
			}
		};

		const applyResult = (result: FsHandleResult) => {
			const ui = {
				cacheCleared: false,
				itemLinksReplaced: false,
				propsPatched: false,
				articleReloaded: false,
				redirected: false,
			};

			if (result.navChanged || result.changedArticles.length > 0 || result.otherCatalogsChanged) {
				clientCache.clear();
				ui.cacheCleared = true;
			}
			const setLinks = setItemLinksRef.current;
			const patchProps = patchItemPropsRef.current;
			if (result.itemLinks) {
				if (setLinks) {
					setLinks(result.itemLinks);
					ui.itemLinksReplaced = true;
				}
			} else if (result.modifiedArticleProps?.length && patchProps) {
				patchProps(result.modifiedArticleProps);
				ui.propsPatched = true;
			}
			const cur = articleRef.current?.path;
			const creator = apiUrlCreatorRef.current;
			const articleStillExists = !result.currentArticleRedirectTo;
			if (cur && creator && articleStillExists && result.changedArticles.includes(cur)) {
				void ArticleUpdaterService.update(creator, { keepLocalEdits: true });
				ui.articleReloaded = true;
			}
			return ui;
		};

		const flushBatch = async (events: FsEventDto[]) => {
			const ownWatcherId = getCurrentWatcherId();
			const article = articleRef.current;
			addEvent("batch", Level.Important, {
				...batchLog.takeBatch(),
				"fs.events": events.length,
				"fs.catalogName": catalogNameRef.current ?? "",
				"fs.currentPath": article?.path ?? "",
				...(ownWatcherId !== undefined && { "fs.ownWatcherId": ownWatcherId }),
			});

			// The article the app opens instead may finish loading before the answer and take over the ref.
			const shownAtFlush = shownArticleAddressRef.current;
			const readerOnArticle = () =>
				!stopped && currentAddress() === shownAtFlush && isSameItemRef(article, articleRef.current);
			const wasOnArticle = readerOnArticle();
			const renameAtFlush = article && getRenameInFlight(article);
			const result = await fetchResult(events, article?.path);
			if (!result || stopped) return;
			const ui = applyResult(result);

			let redirect = result.currentArticleRedirectTo;
			const rename = (article && getRenameInFlight(article)) ?? renameAtFlush;
			if (redirect && rename && wasOnArticle && readerOnArticle()) {
				// A move on disk can reach the watcher before the editor applies the rename response.
				const move = await rename;
				redirect =
					move || !readerOnArticle()
						? null
						: ((await fetchResult(events, article?.path, true))?.currentArticleRedirectTo ?? null);
			}
			if (redirect && wasOnArticle && readerOnArticle()) {
				void routerRef.current.pushPath(redirect, undefined, { keepSticky: true });
				ui.redirected = true;
			}

			addEvent("result", Level.Important, {
				"fs.result.navChanged": result.navChanged,
				"fs.result.changedArticles": result.changedArticles.length,
				"fs.result.otherCatalogsChanged": !!result.otherCatalogsChanged,
				"fs.result.redirect": result.currentArticleRedirectTo ?? "",
				"fs.ui.cacheCleared": ui.cacheCleared,
				"fs.ui.itemLinksReplaced": ui.itemLinksReplaced,
				"fs.ui.propsPatched": ui.propsPatched,
				"fs.ui.articleReloaded": ui.articleReloaded,
				"fs.ui.redirected": ui.redirected,
			});
		};

		const batcher = new FsEventsBatcher<FsEventDto>(
			(events) => traced("fs-events-batch", BATCH_SPAN, () => flushBatch(events)),
			{ canFlush: () => fsEventsPauseCountRef.current === 0 },
		);
		batcherRef.current = batcher;

		void (async () => {
			unlisten = await getCurrentWebviewWindow().listen<FsEventPayload>("fs-event", (ev) => {
				// A batch still in flight from the watcher of the previous workspace holds paths of another root.
				if (ev.payload.id !== getCurrentWatcherId()) return;
				batchLog.payloadReceived(ev.payload);
				batcher.enqueue(ev.payload.events);
			});
			if (stopped) unlisten?.();
		})();

		return () => {
			stopped = true;
			unlisten?.();
			logDiscardedOnStop(batcher.stop(), batchLog);
			if (batcherRef.current === batcher) batcherRef.current = undefined;
		};
	}, [isTauri, workspacePath, batchLog]);
};

export default useFsEventsWatcher;
