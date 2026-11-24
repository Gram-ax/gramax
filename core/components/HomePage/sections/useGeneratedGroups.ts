import { useGlobalSyncCount } from "@core-ui/ContextServices/SyncCount/useSyncCount";
import FavoriteCatalogLinkService from "@ext/article/Favorite/components/FavoriteCatalogLinkService";
import t from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { useMemo } from "react";
import { selectUnpublishedCatalogLinks, UNPUBLISHED_CHANGES_GROUP_ID } from "../unpublishedChanges/unpublishedChanges";
import type { GeneratedGroup } from "./sectionTypes";

const FAVORITES_GROUP_ID = "__favorites__";

export const useGeneratedGroups = (linkByName: Record<string, CatalogLink>): GeneratedGroup[] => {
	const favoriteCatalogLinks = FavoriteCatalogLinkService.value;
	const { syncCounts } = useGlobalSyncCount();
	// Temporarily disabled until the section is needed again.
	const isUnpublishedShown = false;
	const unpublishedCatalogLinks = useMemo(
		() => (isUnpublishedShown ? selectUnpublishedCatalogLinks(Object.values(linkByName), syncCounts) : []),
		[linkByName, syncCounts],
	);

	return [
		{ id: UNPUBLISHED_CHANGES_GROUP_ID, title: t("unpublished-changes"), catalogLinks: unpublishedCatalogLinks },
		{ id: FAVORITES_GROUP_ID, title: t("favorites"), catalogLinks: favoriteCatalogLinks },
	].filter((group) => group.catalogLinks.length > 0);
};
