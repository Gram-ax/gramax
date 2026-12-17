import type { PageProps } from "@components/Pages/models/Pages";
import { useRouter } from "@core/Api/useRouter";
import { useApi } from "@core-ui/hooks/useApi";
import FavoriteService from "@ext/article/Favorite/components/FavoriteService";
import { useCallback } from "react";
import { requestHomeReveal } from "../scroll/homeScrollMemory";
import { selectHomeSections, useHomepageLayoutStore } from "../store/homepageLayoutStore";
import cloneLanding from "../utils/cloneLanding";
import { buildState } from "../utils/homeLayoutBuilders";

/**
 * Leads the user to the card of a catalog whose clone has just started: the home page, or the folder the catalog lives
 * in, scrolled to the card. `goHome` is how the caller gets to the home page — a push, or a refresh when already there.
 * On a cold share-link entry, load the root layout before choosing a destination: Groups has not initialized yet.
 */
const useCloneLanding = () => {
	const router = useRouter();
	const favorites = FavoriteService.value.catalogs;
	const { call: loadHomePage } = useApi<PageProps>({ url: (api) => api.getPageData("/") });

	return useCallback(
		async (catalogName: string, goHome: () => void, options?: { replace?: boolean }) => {
			let sections = selectHomeSections(useHomepageLayoutStore.getState());
			if (sections.length === 0) {
				const page = await loadHomePage();
				if (page?.page === "home") {
					const { activeView } = useHomepageLayoutStore.getState();
					sections = buildState(
						page.data.rootSections?.[activeView] ?? page.data.views[activeView].section,
					).sections;
				}
			}
			const landing = cloneLanding(sections, catalogName, favorites);
			// the user is sent to the card, so it wins over where the screen was left
			requestHomeReveal(landing.href, landing.selector, { overSaved: true });
			if (landing.href === "/") goHome();
			else void (options ? router.pushPath(landing.href, undefined, options) : router.pushPath(landing.href));
		},
		[router, favorites, loadHomePage],
	);
};

export default useCloneLanding;
