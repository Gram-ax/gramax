import { useRouter } from "@core/Api/useRouter";
import FetchService from "@core-ui/ApiServices/FetchService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import { followRenamedPath, whenRenameSettled } from "@core-ui/utils/renameInFlight";
import { isGroupNode } from "@ext/navigation/catalog/SidebarNavigation/utils/isGroupNode";
import NavigationEvents from "@ext/navigation/NavigationEvents";
import type { CategoryLink } from "@ext/navigation/NavigationLinks";
import { useCallback, useEffect, useRef } from "react";
import { navigationTreeStore, useNavigationTreeStore } from "../store/navigationTreeStore";

export type PutArticleIntoGroup = (articlePath: string, group: CategoryLink) => Promise<void>;

/**
 * Reads the router and the api-url context, so it belongs at the tree root — never in a tree item. Both
 * are React contexts, and a context read inside a memoized item defeats the memo: every route change
 * would re-render every item in the catalog.
 *
 * Both go through refs to keep the published callback's identity stable. The router in particular hands
 * back a new object on every render, so a callback depending on it would be rewritten into the store on
 * every render and re-render every item reading it — the same cascade this hook exists to avoid.
 */
export const useProvideCreateArticle = (putIntoGroup?: PutArticleIntoGroup) => {
	const router = useRouter();
	const apiUrlCreator = useApiUrlCreator();
	const routerRef = useRef(router);
	const apiUrlCreatorRef = useRef(apiUrlCreator);
	const putIntoGroupRef = useRef(putIntoGroup);
	const creatingRef = useRef(false);
	const setOnCreateArticle = useNavigationTreeStore((s) => s.setOnCreateArticle);

	routerRef.current = router;
	apiUrlCreatorRef.current = apiUrlCreator;
	putIntoGroupRef.current = putIntoGroup;

	const createArticle = useCallback(async (parentId?: string, afterId?: string) => {
		// Concurrent creates all pick the same free name and race for one file; a click while the
		// previous create is unanswered is dropped instead.
		if (creatingRef.current) return;
		creatingRef.current = true;

		try {
			// The tree still names the file a rename in flight has already left, and the server refuses to
			// place an article next to a path that is gone — the click would be lost without a word.
			const moved = await whenRenameSettled();
			const follow = (id?: string) => (moved && id ? followRenamedPath(id, moved) : id);

			const parent = parentId ? navigationTreeStore.getState().flatIndex[parentId] : undefined;
			const group = isGroupNode(parent) ? parent : undefined;

			const url = group
				? apiUrlCreatorRef.current.createArticle(undefined, undefined)
				: apiUrlCreatorRef.current.createArticle(follow(parentId), follow(afterId));
			const response = await FetchService.fetch(url);
			if (!response.ok) return refreshPage();

			const { pathname, refPath } = (await response.json()) as { pathname: string; refPath: string };
			if (group) await putIntoGroupRef.current?.(refPath, group);
			else if (parentId) navigationTreeStore.getState().toggleExpanded(follow(parentId), true);

			const mutable = { preventGoto: false };
			await NavigationEvents.emit("item-create", { path: pathname, mutable });

			if (!mutable.preventGoto) void routerRef.current.pushPath(pathname);
		} finally {
			creatingRef.current = false;
		}
	}, []);

	useEffect(() => {
		setOnCreateArticle(createArticle);
		return () => setOnCreateArticle(null);
	}, [createArticle, setOnCreateArticle]);
};

const noop = async () => {};

/** Reads the callback the tree root published. Safe inside memoized items: the reference is stable. */
export const useCreateArticle = () => useNavigationTreeStore((s) => s.onCreateArticle) ?? noop;
