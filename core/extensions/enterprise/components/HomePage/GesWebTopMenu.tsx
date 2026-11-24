import TopMenuSearch from "@components/HomePage/TopMenu/Components/TopMenuSearch";
import TopMenuSwitchUiLanguageButton from "@components/HomePage/TopMenu/Components/TopMenuSwitchUiLanguageButton";
import TopMenuThemeToggle from "@components/HomePage/TopMenu/Components/TopMenuThemeToggle";
import TopMenuWrapper, {
	TopMenuLeftSide,
	TopMenuLeftSideActions,
	TopMenuRightSide,
} from "@components/HomePage/TopMenu/Components/TopMenuWrapper";
import { HomeStatusIndicator } from "@components/HomePage/TopMenu/HomeStatusIndicator";
import type { Section } from "@core/SitePresenter/SitePresenter";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import AddCatalogMenu from "@ext/catalog/actions/AddCatalogMenu";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { editCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import UserMenu from "@ext/settings/components/UserMenu";
import SwitchWorkspace from "@ext/workspace/components/SwitchWorkspace";
import { HomeLogo } from "../../../../../apps/web/src/components/Atoms/HomeLogo";

const GesWebTopMenu = ({ section }: { section?: Section }) => {
	const hasWorkspace = WorkspaceService.hasActive();
	const hasEditCatalogPermission = PermissionService.useCheckPermission(
		editCatalogPermission,
		WorkspaceService.current().path,
	);
	const isEnterprise = PageDataContextService.value.conf.activeGesUrl;
	const canEditCatalogContent = !isEnterprise || hasEditCatalogPermission;
	const isLogged = PageDataContextService.value.isLogged;

	let isWorkWithCatalogAllowed = hasWorkspace;
	if (isEnterprise && !isLogged) isWorkWithCatalogAllowed = false;

	return (
		<TopMenuWrapper>
			<TopMenuLeftSide>
				<HomeLogo />
				{isWorkWithCatalogAllowed && (
					<TopMenuLeftSideActions>
						<SwitchWorkspace />
						{canEditCatalogContent && <AddCatalogMenu canCloneCatalog={!isEnterprise} />}
					</TopMenuLeftSideActions>
				)}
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

export default GesWebTopMenu;
