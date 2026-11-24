import type { Environment } from "@app/resolveModule/env";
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
import { HomeStatusIndicator } from "@components/HomePage/TopMenu/HomeStatusIndicator";
import type { HomePageData, Section } from "@core/SitePresenter/SitePresenter";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { GlobalAudioToolbar } from "@ext/ai/components/Audio/Toolbar";
import AddCatalogMenu from "@ext/catalog/actions/AddCatalogMenu";
import { useIsEnterprise } from "@ext/enterprise/utils/useIsEnterprise";
import { GesCloudEditorHomePage } from "@ext/enterprise-cloud/components/HomePage/GesCloudEditorHomePage";
import { useIsGesCloudMode } from "@ext/enterprise-cloud/utils/useIsGesCloudMode";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { editCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import UserMenu from "@ext/settings/components/UserMenu";
import SwitchWorkspace from "@ext/workspace/components/SwitchWorkspace";
import type React from "react";
import { HomeLogo } from "../../../apps/web/src/components/Atoms/HomeLogo";
import WebHomePage from "../../../apps/web/src/components/WebHomePage";

const StaticTopMenu = () => {
	return (
		<TopMenuWrapper>
			<TopMenuLeftSide>
				<HomeLogo />
			</TopMenuLeftSide>
			<TopMenuRightSide>
				<TopMenuSwitchUiLanguageButton />
				<TopMenuThemeToggle />
				<UserMenu showHomeLayoutControls />
			</TopMenuRightSide>
		</TopMenuWrapper>
	);
};

const TauriTopMenu = ({ section }: { section?: Section }) => {
	const hasEditCatalogPermission = PermissionService.useCheckPermission(
		editCatalogPermission,
		WorkspaceService.current().path,
	);
	const isEnterprise = useIsEnterprise();
	const canEditCatalogContent = !isEnterprise || hasEditCatalogPermission;
	const hasWorkspace = WorkspaceService.hasActive();

	return (
		<TopMenuWrapper>
			<TopMenuLeftSide>
				<HomeLogo />
				<TopMenuLeftSideActions>
					{hasWorkspace && <SwitchWorkspace />}
					{canEditCatalogContent && <AddCatalogMenu canCloneCatalog={!isEnterprise} />}
				</TopMenuLeftSideActions>
			</TopMenuLeftSide>
			<TopMenuRightSide>
				{hasWorkspace && <HomeStatusIndicator />}
				{hasWorkspace && <TopMenuSearch section={section} />}
				<TopMenuSwitchUiLanguageButton />
				<TopMenuThemeToggle />
				<UserMenu showHomeLayoutControls />
			</TopMenuRightSide>
		</TopMenuWrapper>
	);
};

const components: Record<Environment, ({ data }: { data: HomePageData }) => React.ReactNode> = {
	tauri: ({ data }) => <TauriHomePage data={data} />,
	static: ({ data }) => <StaticHomePage data={data} />,
	web: ({ data }) => <WebHomePage data={data} />,
	cli: () => null,
	next: () => null,
	test: () => null,
	docportal: () => null,
};

const HomePage = ({ data }: { data: HomePageData }) => {
	const { environment } = usePlatform();
	return components[environment]({ data });
};

const StaticHomePage = ({ data }: { data: HomePageData }) => {
	return (
		<HomePageWrapper>
			<StaticTopMenu />
			<HomePageCatalogListContent data={data} />
			<BottomInfo />
			<GlobalAudioToolbar />
		</HomePageWrapper>
	);
};

const TauriHomePage = ({ data }: { data: HomePageData }) => {
	const isGesCloudMode = useIsGesCloudMode();

	if (isGesCloudMode) return <GesCloudEditorHomePage data={data} />;

	return (
		<HomePageWrapper>
			<TauriTopMenu section={data.views.global.section} />
			<HomePageCatalogListContent data={data} />
			<BottomInfo />
			<GlobalAudioToolbar />
		</HomePageWrapper>
	);
};

export default HomePage;
