import { loadConfigurableResources } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessLoader";
import {
	getShareStatus,
	hasOtherCatalogAccess,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareStatus";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import EnterpriseService from "@ext/enterprise/EnterpriseService";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import {
	configureCatalogPermission,
	configureWorkspacePermission,
	editCatalogContentPermission,
	editCatalogPermission,
} from "@ext/security/logic/Permission/Permissions";
import { useCallback, useRef } from "react";

import { useCatalogResource } from "./useCatalogResource";
import { useCheckShareNotificationsEnabled } from "./useCheckShareNotificationsEnabled";
import { useResourceAccess } from "./useResourceAccess";

export const useShareState = ({ isOpen }: { isOpen: boolean }) => {
	const { catalog, email, gesUrl, token, isCloud, isEnterprise, isOpenSource, page, workspace } =
		useCatalogResource();
	const { isDocportal, isStatic, isStaticCli } = usePlatform();
	const canEdit = PermissionService.useCheckPermission(editCatalogContentPermission, workspace?.path, catalog?.name);
	const canEditCatalog = PermissionService.useCheckPermission(editCatalogPermission, workspace?.path, catalog?.name);
	const canConfigure = PermissionService.useCheckPermission(
		configureCatalogPermission,
		workspace?.path,
		catalog?.name,
	);
	const canConfigureWorkspace = PermissionService.useCheckPermission(configureWorkspacePermission, workspace?.path);
	const isReadOnly = isDocportal || isStatic || isStaticCli || page.conf.isReadOnly;
	const isReader = isReadOnly || ((isEnterprise || isCloud) && !canEdit && !canConfigure);
	const isUnpublished = catalog?.link?.status === "unpublished" || (!catalog?.link?.status && !catalog?.sourceName);
	const canEditAccess = isCloud ? canConfigureWorkspace : canConfigure;
	const canLoadAccess =
		(isEnterprise || isCloud) && !isReader && (isCloud ? canEditAccess : canEditCatalog || canConfigure);
	const {
		canManageCloudEditors,
		editorSeats,
		error,
		isMembersPending,
		membersError,
		isSaving,
		members,
		groups,
		guestsSettings,
		reload,
		resource,
		saveAccess,
	} = useResourceAccess({
		canManageEnterpriseEditors: canConfigureWorkspace,
		canLoadEnterpriseAccessSettings: canConfigureWorkspace || canConfigure,
		enabled: canLoadAccess,
		isOpen,
	});

	const searchOrganizationMembers = useCallback(
		(query: string) => new EnterpriseService(gesUrl).getUsers(query, token),
		[gesUrl, token],
	);
	const lookupMemberNames = useCallback(
		async (emails: string[]) => {
			const service = new EnterpriseService(gesUrl);
			if (!(await service.checkConnector())) return [];
			return service.getUsersByEmails(emails, token);
		},
		[gesUrl, token],
	);
	const ssoGroupsConnector = useRef<Promise<boolean> | null>(null);
	const searchEnterpriseGroups = useCallback(
		async (query: string) => {
			const service = new EnterpriseService(gesUrl);
			ssoGroupsConnector.current ??= service.checkGroupsConnector();
			if (!(await ssoGroupsConnector.current)) return [];
			return service.getGroups(query, token ?? "");
		},
		[gesUrl, token],
	);
	const loadCatalogResources = useCallback(
		() => loadConfigurableResources(gesUrl ?? "", token ?? ""),
		[gesUrl, token],
	);
	const isGes = isEnterprise && !isCloud && Boolean(gesUrl && token);
	const databaseHealth = useCheckShareNotificationsEnabled({ enabled: isOpen && isGes, gesUrl, token });
	const hasOtherAccess = resource?.access ? hasOtherCatalogAccess(resource.access, email) : undefined;

	return {
		accessError: error,
		membersError,
		access: resource?.access ?? null,
		canManageCloudEditors,
		canEditAccess,
		currentUserEmail: email,
		isCurrentCatalogOwner: Boolean(resource?.isCatalogOwner),
		editorSeats,
		organizationMembers: members,
		enterpriseGroups: groups,
		guestsSettings,
		gesUrl: isGes ? gesUrl : undefined,
		searchEnterpriseGroups: isGes ? searchEnterpriseGroups : undefined,
		loadConfigurableResources: isGes ? loadCatalogResources : undefined,
		searchOrganizationMembers: isGes ? searchOrganizationMembers : undefined,
		lookupMemberNames: isGes ? lookupMemberNames : undefined,
		reloadAccess: reload,
		saveAccess,
		canLoadAccess,
		isMembersPending,
		isSaving,
		isCloud,
		isNotificationsEnabled: databaseHealth.notificationsEnabled,
		isCheckNotificationsEnabledPending: databaseHealth.isPending,
		isOpenSource,
		status: getShareStatus({
			isReadOnly,
			isReader,
			isUnpublished,
			isOpenSource,
			canLoadAccess,
			accessError: error,
			hasOtherAccess,
		}),
	};
};
