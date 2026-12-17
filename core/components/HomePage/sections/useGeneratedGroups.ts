import { useGlobalSyncCount } from "@core-ui/ContextServices/SyncCount/useSyncCount";
import FavoriteCatalogLinkService from "@ext/article/Favorite/components/FavoriteCatalogLinkService";
import t from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { useMemo } from "react";
import { selectHomeFavoriteOrder, useHomepageLayoutStore } from "../store/homepageLayoutStore";
import { selectUnpublishedCatalogLinks, UNPUBLISHED_CHANGES_GROUP_ID } from "../unpublishedChanges/unpublishedChanges";
import { applyFavoriteOrder } from "./favoriteOrder";
import type { GeneratedGroup } from "./sectionTypes";

export const FAVORITES_GROUP_ID = "__favorites__";

const orderFavoriteLinks = (links: CatalogLink[], order: string[]) => {
	const byName = new Map(links.map((link) => [link.name, link]));
	return applyFavoriteOrder(Array.from(byName.keys()), order).map((name) => byName.get(name)!);
};

export const useGeneratedGroups = (linkByName: Record<string, CatalogLink>): GeneratedGroup[] => {
	const favoriteCatalogLinks = FavoriteCatalogLinkService.value;
	const favoriteOrder = useHomepageLayoutStore(selectHomeFavoriteOrder);
	const orderedFavorites = favoriteOrder
		? orderFavoriteLinks(favoriteCatalogLinks, favoriteOrder)
		: favoriteCatalogLinks;
	const { syncCounts } = useGlobalSyncCount();
	// Temporarily disabled until the section is needed again.
	const isUnpublishedShown = false;
	const unpublishedCatalogLinks = useMemo(
		() => (isUnpublishedShown ? selectUnpublishedCatalogLinks(Object.values(linkByName), syncCounts) : []),
		[linkByName, syncCounts],
	);

	return [
		{ id: UNPUBLISHED_CHANGES_GROUP_ID, title: t("unpublished-changes"), catalogLinks: unpublishedCatalogLinks },
		{ id: FAVORITES_GROUP_ID, title: t("favorites"), catalogLinks: orderedFavorites },
	].filter((group) => group.catalogLinks.length > 0);
};
