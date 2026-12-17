import { ARTICLE_TOOLBAR_POSITION_CLASS } from "@components/Article/ArticleExtensions";
import ArticlePageError from "@components/Article/ArticlePageError";
import { ArticleReadRenderer } from "@components/Article/ArticleReadRenderer";
import { TextAnchorMissAlert } from "@components/Article/SearchHandler/components/TextAnchorMissAlert";
import ArticleBreadcrumb from "@components/Breadcrumbs/ArticleBreadcrumb";
import BottomInfo from "@components/HomePage/BottomInfo";
import { HomePageCatalogListContent } from "@components/HomePage/Components/HomePageCatalogListContent";
import { HomePageWrapper } from "@components/HomePage/Components/HomePageWrapper";
import TopMenuSearch from "@components/HomePage/TopMenu/Components/TopMenuSearch";
import TopMenuSwitchUiLanguageButton from "@components/HomePage/TopMenu/Components/TopMenuSwitchUiLanguageButton";
import TopMenuThemeToggle from "@components/HomePage/TopMenu/Components/TopMenuThemeToggle";
import TopMenuWrapper, {
	TopMenuLeftSide,
	TopMenuLeftSideActions,
	TopMenuRightSide,
} from "@components/HomePage/TopMenu/Components/TopMenuWrapper";
import CatalogComponent from "@components/Layouts/CatalogLayout/CatalogComponent";
import { AgentChatButton } from "@components/Layouts/CatalogLayout/RightNavigation/AgentChatButton";
import { DocportalHomeLogo } from "@components/Pages/components/DocportalHomeLogo";
import type { PageProps } from "@components/Pages/models/Pages";
import type { HomePageData, Section } from "@core/SitePresenter/SitePresenter";
import type { ReadonlyArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import ArticleViewContainer from "@core-ui/ContextServices/views/articleView/ArticleViewContainer";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import useScrollToArticleAnchor from "@core-ui/hooks/useScrollToArticleAnchor";
import { ArticleSelectionAskAgent } from "@ext/agent/components/panel/ArticleSelectionAskAgent";
import AddCatalogMenu from "@ext/catalog/actions/AddCatalogMenu";
import { SignInEnterprisePrivate } from "@ext/enterprise/components/SingInOut/SignInEnterprisePrivate";
import { SignInDocportal } from "@ext/enterprise/components/SingInOut/SingInOut";
import { ArticleFeedback } from "@ext/enterprise/feedback/components/ArticleFeedback";
import { useIsEnterprise } from "@ext/enterprise/utils/useIsEnterprise";
import ArticleErrorHandler from "@ext/errorHandlers/client/components/ArticleErrorHandler";
import NextPrevious from "@ext/navigation/NextPrevious";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";
import { useSidebar } from "@ui-kit/Sidebar";
import { VIEWPORT_PADDING } from "../../../ui-kit/lib/floating";

const DocportalTopMenu = ({ section }: { section?: Section }) => {
	const workspacePath = WorkspaceService.current()?.path;
	const gesUrl = useIsEnterprise();
	const isLogged = PageDataContextService.value.isLogged;
	const canConfigureWorkspace = PermissionService.useCheckPermission(configureWorkspacePermission, workspacePath);
	const canAddCatalog = canConfigureWorkspace && !gesUrl;

	return (
		<TopMenuWrapper>
			<TopMenuLeftSide>
				<DocportalHomeLogo />
				{canAddCatalog && (
					<TopMenuLeftSideActions>
						<AddCatalogMenu />
					</TopMenuLeftSideActions>
				)}
			</TopMenuLeftSide>
			<TopMenuRightSide>
				<TopMenuSearch section={section} />
				<TopMenuSwitchUiLanguageButton />
				<TopMenuThemeToggle />
				{(!!gesUrl || isLogged) && <SignInDocportal />}
			</TopMenuRightSide>
		</TopMenuWrapper>
	);
};

const HomePage = ({ data }: { data: HomePageData }) => {
	return (
		<HomePageWrapper>
			<DocportalTopMenu section={data.views.global.section} />
			<HomePageCatalogListContent data={data} />
			<BottomInfo />
		</HomePageWrapper>
	);
};

const MobileAgentChatButton = () => {
	const { isMobile } = useSidebar();
	if (!isMobile) return null;

	return (
		<div className={ARTICLE_TOOLBAR_POSITION_CLASS} style={{ bottom: VIEWPORT_PADDING }}>
			<div className="pointer-events-auto">
				<AgentChatButton />
			</div>
		</div>
	);
};

const CatalogPage = ({ data }: { data: ReadonlyArticlePageData }) => {
	const gesUrl = PageDataContextService.value.conf.activeGesUrl;
	const isLogged = PageDataContextService.value.isLogged;
	useScrollToArticleAnchor(data);

	if (gesUrl && data.articleProps.errorCode === 403 && !isLogged) {
		return <SignInEnterprisePrivate />;
	}

	return (
		<CatalogComponent data={data}>
			<ArticleViewContainer data={data}>
				<ArticleErrorHandler resetKey={data.articleProps.logicPath}>
					<ArticleBreadcrumb hasPreview={false} itemLinks={data.itemLinks} showActions={false} />
					<TextAnchorMissAlert articlePath={data.articleProps.ref.path} />
					{data.pageError ? (
						<ArticlePageError error={data.pageError} />
					) : (
						<ArticleReadRenderer data={data} isReadOnly={true} key={data?.articleProps?.ref?.path} />
					)}
					{!data.pageError && <ArticleFeedback />}
					{!data.pageError && <ArticleSelectionAskAgent />}
					<NextPrevious itemLinks={data.itemLinks} />
				</ArticleErrorHandler>
				<MobileAgentChatButton />
			</ArticleViewContainer>
		</CatalogComponent>
	);
};

export const DocportalPage = ({ data }: { data: PageProps }) => {
	return data.page === "article" ? (
		<CatalogPage data={data.data as ReadonlyArticlePageData} />
	) : (
		<HomePage data={data.data} />
	);
};
