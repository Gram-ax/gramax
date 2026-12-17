import { SharePopoverContent } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/components/SharePopoverContent";
import { useShareState } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useShareState";
import { useShareExportStore } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareExportStore";
import {
	resetSharePopoverStore,
	useSharePopoverStore,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverStore";
import type { ShareStatus } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareStatus";
import { useRouter } from "@core/Api/useRouter";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { ConnectStorageDialog } from "@ext/catalog/actions/ConnectStorage";
import { useGesPublishNewCatalog } from "@ext/enterprise/components/Catalog/GesConnectStorage";
import { useGesCloudPublishNewCatalog } from "@ext/enterprise-cloud/components/Catalog/ConnectStorage";
import t from "@ext/localization/locale/translate";
import useHasRemoteStorage from "@ext/storage/logic/utils/useHasRemoteStorage";
import UnsupportedElementsDialog from "@ext/wordExport/components/UnsupportedElementsDialog";
import { GlassToolbar, GlassToolbarButton, GlassToolbarIcon, GlassToolbarText } from "@ui-kit/GlassToolbar";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useEffect, useState } from "react";

const icons: Record<ShareStatus, IconCode> = {
	reader: "forward",
	unpublished: "lock",
	web: "globe",
	restricted: "lock-open",
	closed: "lock",
	loading: "lock",
	unknown: "lock",
};

export const ShareComponent = () => {
	const isOpen = useSharePopoverStore((state) => state.isOpen);
	const setIsOpen = useSharePopoverStore((state) => state.setOpen);
	const preferences = useSharePopoverStore((state) => state.preferences);
	const changePreferences = useSharePopoverStore((state) => state.changePreferences);
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	const unsupportedDocx = useShareExportStore((state) => state.unsupported);
	const routerPath = useRouter().path;
	const [hasUnsentInvitations, setHasUnsentInvitations] = useState(false);
	const [isCloseRequested, setIsCloseRequested] = useState(false);
	const [isConnectStorageOpen, setIsConnectStorageOpen] = useState(false);
	const cloudPublish = useGesCloudPublishNewCatalog();
	const gesPublish = useGesPublishNewCatalog();
	const hasRemoteStorage = useHasRemoteStorage();
	const {
		status,
		isOpenSource,
		accessError,
		membersError,
		access,
		canEditAccess,
		canManageCloudEditors,
		currentUserEmail,
		isCurrentCatalogOwner,
		editorSeats,
		canLoadAccess,
		isMembersPending,
		isSaving,
		isCloud,
		isNotificationsEnabled,
		isCheckNotificationsEnabledPending,
		organizationMembers,
		enterpriseGroups,
		guestsSettings,
		gesUrl,
		searchEnterpriseGroups,
		loadConfigurableResources,
		searchOrganizationMembers,
		lookupMemberNames,
		reloadAccess,
		saveAccess,
	} = useShareState({ isOpen });
	const publishesToGes =
		!isCloud && Boolean(PageDataContextService.value.conf.enterprise.gesUrl) && !hasRemoteStorage;

	const onOpenChange = (open: boolean) => {
		if (!open && hasUnsentInvitations) {
			setIsCloseRequested(true);
			return;
		}
		setIsOpen(open);
	};

	// A popover opened for a tree item must not outlive the page: it would share and export the old item.
	// biome-ignore lint/correctness/useExhaustiveDependencies: closes on a page change only
	useEffect(() => {
		if (useSharePopoverStore.getState().isOpen) onOpenChange(false);
	}, [routerPath]);
	useEffect(
		() => () => {
			resetSharePopoverStore();
			const exportStore = useShareExportStore.getState();
			exportStore.cancelPdfIfActive();
			exportStore.dismissUnsupported();
		},
		[],
	);

	const onCloseRequestResolved = (shouldClose: boolean) => {
		setIsCloseRequested(false);
		if (shouldClose) setIsOpen(false);
	};

	const publishCatalog = () => {
		setIsOpen(false);
		if (isCloud) void cloudPublish.publish();
		else if (publishesToGes) void gesPublish.publish();
		else setIsConnectStorageOpen(true);
	};

	const icon = icons[status];
	const title =
		isOpenSource && status === "unpublished"
			? t("catalog.share.restricted.title")
			: t(`catalog.share.${status}.title`);

	return (
		<GlassToolbar className="shrink-0" variant="single">
			<Popover onOpenChange={onOpenChange} open={isOpen}>
				<Tooltip>
					<TooltipTrigger asChild>
						<PopoverTrigger asChild>
							<GlassToolbarButton
								aria-label={t("catalog.share.name")}
								data-testid="catalog-share-trigger"
								focusable
							>
								<GlassToolbarIcon icon={icon} />
								<GlassToolbarText className="hidden text-sm leading-4 font-normal [@container_catalog-viewport_(min-width:_1024px)]:[html[data-left-sidebar-pinned=true]_&]:inline">
									{t("catalog.share.name")}
								</GlassToolbarText>
							</GlassToolbarButton>
						</PopoverTrigger>
					</TooltipTrigger>
					<TooltipContent className="flex gap-2">
						<div className="flex items-center gap-1.5 font-semibold">
							<Icon className="size-3 shrink-0" icon={icon} />
							<span>{title}</span>
						</div>
						<div>
							{isOpenSource || status === "reader"
								? t("catalog.share.reader.description")
								: t(`catalog.share.${status}.description`)}{" "}
							{!isOpenSource && status !== "reader" && t("catalog.share.hint")}
							{isOpenSource && status !== "reader" && ` ${t("catalog.share.git-hint")}`}
						</div>
					</TooltipContent>
				</Tooltip>
				<PopoverContent
					align="end"
					className="w-[27rem] max-w-[var(--radix-popover-content-available-width)] p-2"
					onEscapeKeyDown={(event) => {
						const active = document.activeElement;
						if (
							active instanceof HTMLInputElement &&
							active.matches('[data-share-member-search="true"]') &&
							active.value
						)
							event.preventDefault();
					}}
					sideOffset={8}
				>
					<SharePopoverContent
						access={access}
						accessError={accessError}
						canEditAccess={canEditAccess}
						canLoadAccess={canLoadAccess}
						canManageCloudEditors={canManageCloudEditors}
						currentUserEmail={currentUserEmail}
						editorSeats={editorSeats}
						enterpriseGroups={enterpriseGroups}
						gesUrl={gesUrl}
						guestsSettings={guestsSettings}
						isCheckNotificationsEnabledPending={isCheckNotificationsEnabledPending}
						isCloseRequested={isCloseRequested}
						isCloud={isCloud}
						isCurrentCatalogOwner={isCurrentCatalogOwner}
						isMembersPending={isMembersPending}
						isNotificationsEnabled={isNotificationsEnabled}
						isOpenSource={isOpenSource}
						isSaving={isSaving}
						isUnpublished={status === "unpublished"}
						loadConfigurableResources={loadConfigurableResources}
						lookupMemberNames={lookupMemberNames}
						membersError={membersError}
						onAccessChange={saveAccess}
						onCloseRequestResolved={onCloseRequestResolved}
						onPreferencesChange={changePreferences}
						onPublishCatalog={publishesToGes && !gesPublish.canPublish ? undefined : publishCatalog}
						onReloadAccess={reloadAccess}
						onUnsentInvitationsChange={setHasUnsentInvitations}
						organizationMembers={organizationMembers}
						preferences={preferences}
						searchEnterpriseGroups={searchEnterpriseGroups}
						searchOrganizationMembers={searchOrganizationMembers}
					/>
				</PopoverContent>
			</Popover>
			{!isCloud && <ConnectStorageDialog onOpenChange={setIsConnectStorageOpen} open={isConnectStorageOpen} />}
			{unsupportedDocx && unsupportedDocx.job.catalogName === catalogName && (
				<UnsupportedElementsDialog
					onCancel={() => useShareExportStore.getState().dismissUnsupported()}
					onContinue={() => useShareExportStore.getState().continueWithUnsupported()}
					unsupported={unsupportedDocx.elements}
				/>
			)}
		</GlassToolbar>
	);
};
