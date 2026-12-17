import { RightNavigationTop } from "@components/Layouts/CatalogLayout/RightNavigation/RightNavigaitonTop";
import RightNavigation from "@components/Layouts/CatalogLayout/RightNavigation/RightNavigation";
import { RightNavigationBottom } from "@components/Layouts/CatalogLayout/RightNavigation/RightNavigationBottom";
import RightNavigationLayout from "@components/Layouts/CatalogLayout/RightNavigation/RightNavigationLayout";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { ReaderCommentsLinkProvider } from "@ext/enterprise/feedback/components/ReaderCommentsLinkProvider";
import { EXPANDED_RIGHT_NAVIGATION_CONTENT_CLASS_NAME } from "./constants";

const RightNavigationComponent = () => {
	const catalogNotFound = useCatalogPropsStore((state) => state.data?.notFound);
	if (catalogNotFound) return <RightNavigationTop />;

	return (
		<ReaderCommentsLinkProvider>
			<RightNavigationTop />
			{/* The underlay turns pointer events on for its direct children: a box here would cover the article scrollbar. */}
			<div className={EXPANDED_RIGHT_NAVIGATION_CONTENT_CLASS_NAME}>
				<RightNavigationLayout>
					<div className="flex min-h-0 flex-1 flex-col">
						<RightNavigation />
					</div>
				</RightNavigationLayout>
			</div>
			<RightNavigationBottom />
		</ReaderCommentsLinkProvider>
	);
};

export default RightNavigationComponent;
