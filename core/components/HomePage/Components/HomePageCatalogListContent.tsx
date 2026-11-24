import { useLoadAvailableCatalogs } from "@components/HomePage/AvailableCatalogs/useLoadAvailableCatalogs";
import Groups from "@components/HomePage/Groups";
import NoneGroups from "@components/HomePage/NoneGroups";
import type { HomePageData, Section } from "@core/SitePresenter/SitePresenter";
import FavoriteCatalogLinkService from "@ext/article/Favorite/components/FavoriteCatalogLinkService";
import { isWidgetItem } from "@ext/workspace/WorkspaceConfig";

const hasWidgets = (section: Section): boolean =>
	(section.layoutItems ?? []).some(isWidgetItem) || Object.values(section.sections ?? {}).some(hasWidgets);

export const HomePageCatalogListContent = ({ data }: { data: HomePageData }) => {
	const isLoadingAvailableCatalogs = useLoadAvailableCatalogs();
	const hasContent =
		data.catalogsLinks.length > 0 || Object.values(data.views).some(({ section }) => hasWidgets(section));

	return hasContent ? (
		<FavoriteCatalogLinkService.Init value={data.catalogsLinks}>
			<Groups
				className="groups"
				hasPersonalOverride={data.hasPersonalOverride}
				rootSections={data.rootSections}
				views={data.views}
			/>
		</FavoriteCatalogLinkService.Init>
	) : (
		<NoneGroups isLoadingAvailableCatalogs={isLoadingAvailableCatalogs} />
	);
};
