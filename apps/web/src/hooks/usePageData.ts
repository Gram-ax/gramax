import getApp from "@app/web/app";
import getCommands from "@app/web/commands";
import type Query from "@core/Api/Query";
import { parserQuery } from "@core/Api/Query";
import { Router as BaseRouter } from "@core/Api/Router";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import AppBusy, { type BusyHold } from "@core-ui/AppBusy";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import getPageTitle from "@core-ui/getPageTitle";
import { emitApiEvent } from "@core-ui/hooks/useApi";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import isSameItemRef from "@core-ui/utils/isSameItemRef";
import { catalogOfPath } from "@core-ui/utils/stickyQueryParams";
import { takeGesCloneReturn } from "@ext/enterprise/utils/gesCloneReturn";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import getCommitOidFromPathname from "@ext/git/actions/Revisions/logic/utils/getCommitOidFromPathname";
import { getQueryForDiffFromCatalogName } from "@ext/git/actions/Revisions/logic/utils/getQueryForDiffFromCatalogName";
import {
	getLiveDiffState,
	getStoredMarkdownMode,
	setLiveDiffState,
} from "@ext/git/core/Diff/components/store/DiffPreferenceStore";
import Localizer from "@ext/localization/core/Localizer";
import t from "@ext/localization/locale/translate";
import { logError, span } from "@ext/loggers/opentelemetry";
import NavigationEvents from "@ext/navigation/NavigationEvents";
import { isCloningStatus } from "@ext/navigation/NavigationLinks";
import { showPluginCompatibilityToast } from "@plugins/components/showPluginCompatibilityToast";
import { loadRouteWorkspacePlugins } from "@plugins/index";
import { toast } from "@ui-kit/Toast";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { GramaxData } from "../Gramax";
import useLocation from "../logic/Api/useLocation";

const getData = async (route: string, query: Query) => {
	const app = await getApp();
	const commands = getCommands(app);
	await loadRouteWorkspacePlugins({
		route,
		app,
		commands,
		onPluginLoadError: (pluginName) =>
			toast(t("plugins.messages.load-error").replace("{name}", pluginName), { status: "error" }),
		onPluginCompatibilityIssue: (issue) => showPluginCompatibilityToast(issue.pluginName),
		onError: (error) => span()?.recordException(error as Error),
	});
	const language = RouterPathProvider.parsePath(route).language;
	const ctx = await app.contextFactory.fromWeb({
		language,
		query,
	});

	const commitScoped = Boolean(getCommitOidFromPathname(query?.scope) || getCommitOidFromPathname(route));
	const { liveDiffEnabled, liveOldScope, liveCatalogName } = getLiveDiffState();
	const routeCatalog = extractCatalogName(catalogOfPath(route));
	const sameCatalogDiff = !commitScoped && liveDiffEnabled && (!liveCatalogName || liveCatalogName === routeCatalog);
	if (!commitScoped && liveDiffEnabled && liveCatalogName && liveCatalogName !== routeCatalog) {
		setLiveDiffState(false, undefined);
	}
	const optionsForDiff = sameCatalogDiff
		? { diff: true as const, scope: null, oldScope: liveOldScope ?? "HEAD" }
		: getQueryForDiffFromCatalogName(route, query);
	const mode =
		(query.mode as ArticlePageData["mode"]) ?? (!commitScoped && getStoredMarkdownMode() ? "markdown" : undefined);

	const data = await commands.page.getPageData.do({
		ctx,
		path: route,
		linkHost: query.linkHost,
		exactArticle: query.exactArticle === "true",
		options: {
			mode,
			...(optionsForDiff ? optionsForDiff : {}),
		},
	});
	emitApiEvent("on-did-command", { command: commands.page.getPageData.path, args: { path: route }, result: null });
	return data;
};

// used for handling opening urls of cloning catalogs; we don't want to open them yet
const filterOutPageData = (data: ArticlePageData, setLocation: (path: string) => void) => {
	if (isCloningStatus(data?.catalogProps?.link?.status)) {
		setLocation("/");
		return true;
	}

	return false;
};

/**
 * `path` and `query` come from wouter and carry no hash, so navigating to the same route with a
 * different hash changes neither: `setLocation` re-renders nothing, `refresh` keeps its identity,
 * the effect that calls it never re-runs — and the navigation hold taken in `navigateTo` is never
 * consumed, so the app stays "busy" for the rest of the page's life. Compare on what wouter
 * can actually observe, and refresh directly when it will not change.
 */
const isSameRoute = (url: string, path: string, query: string) => {
	const [pathname, search = ""] = url.split("#")[0].split("?");
	return pathname === path && search === query;
};

const withTitle = (shown: Extract<GramaxData, { page: "article" }>, title: string): GramaxData => ({
	...shown,
	data: { ...shown.data, articleProps: { ...shown.data.articleProps, title } },
});

const getIsPreventNextPushRefresh = () => {
	if (BaseRouter.preventNextPushRefresh) {
		BaseRouter.preventNextPushRefresh = false;
		return true;
	}
	return false;
};

/**
 * The open page: what is on screen, which view holds it, and when it is re-read. A rename is the one
 * move that changes the address without changing the page — the editor, its caret and the text typed
 * since the title have to survive it — so it is answered here in place of a read.
 */
const usePageData = () => {
	const [path, setLocation, query] = useLocation();
	const [data, setData] = useState<GramaxData>();
	const [error, setError] = useState<DefaultError>();
	const refreshCounterRef = useRef(0);
	// Held from the first sign a navigation is happening (window.navigateTo, or a rename-driven
	// refresh) until the read it covers settles — an e2e wait target, so it must stay continuous
	// across a request an in-flight one invalidates, not drop to 0 between them.
	const navigationHoldRef = useRef<BusyHold | null>(null);
	// A number, not a path: `untitled.md` comes back for the next new article, and a path-shaped key
	// would call the two views one and keep the first article's editor on the second.
	const viewGenRef = useRef(0);
	const [viewKey, setViewKey] = useState<string>(null);
	// The url a rename moved the page to. Not a flag: a rename to the same name changes no address,
	// and a flag armed for a move that never happened would swallow the next real navigation.
	const movedToRef = useRef<string>(null);

	// Written in a layout effect: a render React throws away must not leave data here.
	const dataRef = useRef<GramaxData>(null);
	const viewKeyRef = useRef<string>(null);
	const pathRef = useRef(path);
	const queryRef = useRef(query);
	useLayoutEffect(() => {
		dataRef.current = data;
		viewKeyRef.current = viewKey;
		pathRef.current = path;
		queryRef.current = query;
	});

	useEffect(() => {
		const token = NavigationEvents.on("item-rename", ({ from, patch, view, moved, mutable }) => {
			const shown = dataRef.current;
			const isShownView =
				shown?.page === "article" &&
				isSameItemRef(shown.data.articleProps?.ref, from) &&
				(view === null || view === viewKeyRef.current);
			// A title edit is not a navigation: the address stays as the reader opened it (an alias is
			// not the canonical pathname), and a read in flight is let land. The page data is left as
			// loaded: replacing it resets the article props store to the copy taken at load, dropping
			// what reached the store since (the table of contents, property edits). The store gets the
			// title from the editor's own listener; only the tab title is this hook's.
			if (!moved) {
				if (isShownView) document.title = getPageTitle(withTitle(shown, patch.title));
				return;
			}
			// The rename is not this page's: another article is on screen, the reader is already on the
			// way to one (its read is in flight and must land), or the path in `from` has been reused by
			// a newer view since the rename went out.
			const ours = isShownView && pathRef.current === shown.path;
			if (!ours) {
				mutable.preventGoto = true;
				return;
			}

			// The command spells the address without a leading slash, the router keeps one. Brought to
			// the router's spelling here, where the command's answer enters the page; the props keep
			// the command's spelling, because they are sent back to it as such.
			const pathname = Localizer.sanitize(patch.pathname);

			if (shown.path !== pathname) movedToRef.current = pathname;
			// A read already in flight for the old url is obsolete — retire it before it lands. Its hold
			// goes with it: the page is answered right here, and no read follows to release it.
			refreshCounterRef.current++;
			navigationHoldRef.current?.release();
			navigationHoldRef.current = null;
			setData({
				...shown,
				path: pathname,
				data: { ...shown.data, articleProps: { ...shown.data.articleProps, ...patch } },
			});
		});
		return () => NavigationEvents.off(token);
	}, []);

	/**
	 * Reads the page now at the address, not the one this callback was made on. `Gramax` re-renders on new
	 * data only, so the global `refreshPage` keeps the callback of the page being left until the next one
	 * arrives, and Home calls it while the clones of a first sign-in settle. Reading its own `path` there
	 * re-read Home, retired the read of the catalog just clicked, and left Home on screen under the
	 * catalog's address for good.
	 */
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new address must yield a new callback — the effect below re-reads on it
	const refresh = useCallback(async () => {
		const path = pathRef.current;
		const query = queryRef.current;
		const parsedQuery = parserQuery(query);
		const isGesCallback = Boolean(parsedQuery.oneTimeCode);
		const requestId = ++refreshCounterRef.current;
		navigationHoldRef.current ??= AppBusy.hold("navigation");
		const navigationHold = navigationHoldRef.current;
		try {
			window.onNavigate?.(path);
			// Must not fetch at all: live compare relies on this navigation making no request.
			if (getIsPreventNextPushRefresh()) return;
			try {
				const data = await getData(path, parsedQuery);

				if (requestId !== refreshCounterRef.current) return;

				if (!isGesCallback) {
					if (data?.page === "home") {
						const gesReturn = takeGesCloneReturn(data.data.catalogsLinks);
						if (gesReturn) {
							setLocation(gesReturn, { replace: true });
							return;
						}
					} else {
						takeGesCloneReturn();
					}
				}

				if (filterOutPageData(data?.data as ArticlePageData, setLocation)) return;

				// A read of the article already on screen keeps its view — remounting would drop the caret.
				const shown = dataRef.current;
				const shownRef = shown?.page === "article" ? shown.data.articleProps?.ref : null;
				const nextRef = (data?.data as ArticlePageData)?.articleProps?.ref;
				if (!isSameItemRef(shownRef, nextRef)) setViewKey(String(++viewGenRef.current));
				setData({ path, ...data });
			} catch (err) {
				if (requestId !== refreshCounterRef.current) return;
				logError("page-data-failed", err);
				setError(err);
			}
		} finally {
			// Only the request that still owns the counter releases — an invalidated one's hold was
			// already handed to whichever request superseded it (or released by it, if that one is
			// itself done by the time this one gets here).
			if (requestId === refreshCounterRef.current && navigationHoldRef.current === navigationHold) {
				navigationHold.release();
				navigationHoldRef.current = null;
			}
		}
	}, [path, setLocation, query]);

	if (typeof window !== "undefined") {
		window.navigateTo = useCallback(
			(url: string) => {
				navigationHoldRef.current ??= AppBusy.hold("navigation");
				// Invalidate an in-flight refresh synchronously. The next refresh reuses this hold, so
				// AppBusy stays continuous while obsolete work stops owning readiness.
				refreshCounterRef.current++;
				try {
					ModalToOpenService.resetValue();
					window.resetIsFirstLoad?.();
					if (isSameRoute(url, path, query)) {
						void refresh();
					} else {
						setData(undefined);
						setLocation(url);
					}
				} catch (error) {
					navigationHoldRef.current?.release();
					navigationHoldRef.current = null;
					throw error;
				}
			},
			[path, query, refresh, setLocation],
		);
	}

	// The url a rename just replaced is already on screen, content and view included: reading it again
	// would rebuild the editor from the new content and take the caret with it. Cleared either way — a
	// leftover marker must never decide anything about a later navigation.
	useEffect(() => {
		const moved = movedToRef.current === path;
		movedToRef.current = null;
		if (moved) return;
		void refresh();
	}, [refresh, path]);

	useEffect(() => {
		if (data) document.title = getPageTitle(data);
	}, [data]);

	return { data, error, viewKey, refresh, setData, setLocation };
};

export default usePageData;
