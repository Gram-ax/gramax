import { CatalogFloatingPanels } from "@components/Layouts/CatalogLayout/CatalogFloatingPanels";
import RightNavigationComponent from "@components/Layouts/CatalogLayout/RightNavigation/RightNavigationComponent";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import { useSidebarsPinStore } from "@core-ui/ContextServices/Sidebars/SidebarsPinStore";
import useArticleScrollPosition from "@core-ui/hooks/useArticleScrollPosition";
import { useIsEditorApp } from "@core-ui/hooks/useIsEditorApp";
import { useNativeTitlebarOffset } from "@core-ui/hooks/useNativeTitlebarOffset";
import { useWindowControlsSide } from "@core-ui/hooks/useWindowControlsSide";
import { ArticleConflictProvider } from "@ext/git/core/GitConflict/components/ArticleConflictProvider";
import { OpenFragmentFromQuery } from "@ext/markdown/elements/fragment/edit/components/OpenFragmentFromQuery";
import { SidebarInset, SidebarProvider } from "@ui-kit/Sidebar";
import type { CSSProperties } from "react";
import ArticleComponent from "./ArticleLayout/ArticleComponent";
import CatalogLayout from "./CatalogLayout";
import { CatalogViewportLayout } from "./CatalogViewportLayout";
import LeftNavigationComponent from "./LeftNavigation/LeftNavigationComponent";

const SIDEBAR_STYLE = { "--sidebar-width": "var(--left-nav-width)" } as CSSProperties;

const pinLeftOnOpen = (open: boolean) => {
	if (open) useSidebarsPinStore.getState().setLeftPinned(true);
};

const CatalogComponent = ({ data, children }: { data: ArticlePageData; children: JSX.Element }) => {
	useNativeTitlebarOffset(useWindowControlsSide());
	useArticleScrollPosition(data);
	const isEditorApp = useIsEditorApp();

	return (
		<CatalogLayout>
			<SidebarProvider
				className="h-full min-h-0 w-full"
				onOpenChange={pinLeftOnOpen}
				open={false}
				style={SIDEBAR_STYLE}
			>
				<LeftNavigationComponent />
				<SidebarInset className="min-h-0 min-w-0 bg-transparent">
					<ArticleConflictProvider>
						<CatalogViewportLayout rightNavigation={<RightNavigationComponent />}>
							<ArticleComponent article={children} />
						</CatalogViewportLayout>
					</ArticleConflictProvider>
					<CatalogFloatingPanels />
					{isEditorApp && <OpenFragmentFromQuery />}
				</SidebarInset>
			</SidebarProvider>
		</CatalogLayout>
	);
};

export default CatalogComponent;
