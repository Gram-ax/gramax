import { useAccessInvitations } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useAccessInvitations";
import {
	type AccessRowEditing,
	useAccessRowSave,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useAccessRowSave";
import { useCopyFeedback } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useCopyFeedback";
import { editorRoleStates } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/editorRoleStates";
import { normalizeEmail } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/normalizeEmail";
import type { SaveAccess } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessSave";
import {
	type DraftAccessUser,
	isCurrentOwnerRow,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareDraftAccess";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { useShareUrl } from "@core-ui/hooks/useShareUrl";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type { Admin } from "@ext/enterprise/components/admin/Admin";
import type { GroupsSettings } from "@ext/enterprise/components/admin/settings/groups/types/GroupsComponentTypes";
import type { GuestsSettings } from "@ext/enterprise/components/admin/settings/guests/types/GuestsComponent";
import type {
	ClientAccess,
	ResourcesSettings,
} from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import type { searchGroupInfo } from "@ext/enterprise/EnterpriseService";
import { Page } from "@ext/enterprise/types/Page";
import type { GesCloudOrganizationSettingsModal } from "@ext/enterprise-cloud/components/organizationSettings/OrganizationSettings";
import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import GesCloudOrgSettingsPage from "@ext/enterprise-cloud/types/GesCloudOrgSettingsPage";
import useIsOffline from "@ext/errorHandlers/hooks/useIsOffline";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { AccessRoleControl } from "./AccessRoleControl";
import { GroupAccessSection, GroupSearchResults } from "./GroupAccessSection";
import { GuestAccessSection, GuestSearchResults } from "./GuestAccessSection";
import { InviteField } from "./InviteField";
import { OfflineTooltip } from "./OfflineTooltip";
import { RoleSelect } from "./RoleSelect";
import { SendInvitationsButton } from "./SendInvitationsButton";
import { UnsentInvitationsDialog } from "./UnsentInvitationsDialog";
import { UserAccessSection, UserSearchResults } from "./UserAccessSection";

export type CatalogAccessSettingsProps = {
	access: ClientAccess | null;
	canEditAccess: boolean;
	canManageCloudEditors: boolean;
	currentUserEmail?: string;
	isCurrentCatalogOwner: boolean;
	editorSeats: { count: number; editors: string[] } | null;
	isCloud: boolean;
	isNotificationsEnabled: boolean | null;
	isCheckNotificationsEnabledPending: boolean;
	isCloseRequested: boolean;
	isMembersPending?: boolean;
	isSaving: boolean;
	membersError: boolean;
	organizationMembers: GesCloudMember[];
	enterpriseGroups: GroupsSettings;
	guestsSettings?: GuestsSettings | null;
	gesUrl?: string;
	searchEnterpriseGroups?: (query: string) => Promise<searchGroupInfo[]>;
	loadConfigurableResources?: () => Promise<ResourcesSettings[]>;
	searchOrganizationMembers?: (query: string) => Promise<Array<{ email: string; name: string }>>;
	lookupMemberNames?: (emails: string[]) => Promise<Array<{ email: string; name: string }>>;
	onAccessChange: SaveAccess;
	onReloadAccess: () => Promise<void>;
	onCloseRequestResolved: (shouldClose: boolean) => void;
	onUnsentInvitationsChange: (hasUnsentInvitations: boolean) => void;
};

export const CatalogAccessSettings = ({
	access,
	canEditAccess,
	canManageCloudEditors,
	currentUserEmail,
	isCurrentCatalogOwner,
	editorSeats,
	isCloud,
	isNotificationsEnabled,
	isCheckNotificationsEnabledPending,
	isCloseRequested,
	isMembersPending = false,
	isSaving,
	membersError,
	organizationMembers,
	enterpriseGroups,
	guestsSettings,
	gesUrl,
	searchEnterpriseGroups,
	loadConfigurableResources,
	searchOrganizationMembers,
	lookupMemberNames,
	onAccessChange,
	onCloseRequestResolved,
	onReloadAccess,
	onUnsentInvitationsChange,
}: CatalogAccessSettingsProps) => {
	// A catalog role in GES Cloud never changes the organization role: Editor and Owner stay with organization editors.
	const canAssignEditorSeats = !isCloud && canManageCloudEditors;
	const canInviteByEmail = isCloud && canManageCloudEditors;
	const hasAccessSections = !isCloud;
	const [isRoleSelectOpen, setIsRoleSelectOpen] = useState(false);
	const scrollContainerRef = useRef<HTMLDivElement>(null);
	const pendingScrollKeyRef = useRef<string | null>(null);
	const saveOnly =
		isNotificationsEnabled === false ||
		(Boolean(gesUrl) && !isCheckNotificationsEnabledPending && isNotificationsEnabled === null);
	const { savingRow, saveRow } = useAccessRowSave({
		access,
		canEditAccess,
		isSaving,
		notifyRoleChanges: !isCloud && !saveOnly,
		onAccessChange,
	});
	const catalogPath = useCatalogPropsStore((state) => state.data?.link?.pathname ?? "");
	const catalogUrl = useShareUrl(catalogPath);
	const { isCopied, onCopy } = useCopyFeedback(catalogUrl);
	const isOffline = useIsOffline();
	const rowEditing: AccessRowEditing = { canEditAccess, isOffline, isSaving, savingRow };
	const {
		addGroup,
		addGuest,
		addInvitations,
		addMembers,
		allOrganizationMembers,
		blockedGuestEmail,
		clearDrafts,
		directoryError,
		draftCount,
		draftEmails,
		draftUsers,
		foundGroupRows,
		foundGuestRows,
		groupResults,
		groupRowEditing,
		groupRows,
		guestResults,
		guestRowEditing,
		guestRows,
		handleSearchKeyDown,
		hasDrafts,
		hasSearchResults,
		isCurrentUserCatalogEditor,
		isDirectoryPending,
		isMemberNamesPending,
		isSavingDrafts,
		membersByEmail,
		newGuest,
		query,
		queryInvitations,
		role,
		saveDrafts,
		searchResults,
		setQuery,
		setSelectedRole,
		updateRole,
		users,
	} = useAccessInvitations({
		access,
		canAssignEditorSeats,
		canInviteByEmail,
		canManageCloudEditors,
		currentUserEmail,
		editorSeats,
		enterpriseGroups,
		guestsSettings,
		hasAccessSections,
		isCurrentCatalogOwner,
		loadConfigurableResources,
		lookupMemberNames,
		notifyInvitations: !isCloud && !saveOnly,
		onAccessChange,
		onItemAdded: (scrollKey) => {
			pendingScrollKeyRef.current = scrollKey;
		},
		onUnsentInvitationsChange,
		organizationMembers,
		rowEditing,
		saveRow,
		searchEnterpriseGroups,
		searchOrganizationMembers,
	});
	useEffect(() => {
		if (query || !pendingScrollKeyRef.current) return;
		const scrollKey = pendingScrollKeyRef.current;
		pendingScrollKeyRef.current = null;
		const container = scrollContainerRef.current;
		if (!container) return;
		const row = Array.from(container.querySelectorAll<HTMLElement>("[data-access-row]")).find(
			(element) => element.dataset.accessRow === scrollKey,
		);
		if (!row) return;
		const containerRect = container.getBoundingClientRect();
		const rowRect = row.getBoundingClientRect();
		const top = Math.max(
			0,
			container.scrollTop + (rowRect.top - containerRect.top) - (container.clientHeight - rowRect.height) / 2,
		);
		const behavior = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
		container.scrollTo?.({ top, behavior });
	}, [query]);
	const openOrganizationSettings = (page: GesCloudOrgSettingsPage) => {
		const id = ModalToOpenService.addModal<ComponentProps<typeof GesCloudOrganizationSettingsModal>>(
			ModalToOpen.GesCloudOrganizationSettings,
			{
				initialPage: page,
				onClose: () => {
					ModalToOpenService.removeModal(id);
					void onReloadAccess();
				},
			},
		);
	};
	const openUserSettings = () => {
		if (isCloud) {
			openOrganizationSettings(GesCloudOrgSettingsPage.MEMBERS);
			return;
		}
		if (!gesUrl) return;
		const id = ModalToOpenService.addModal<ComponentProps<typeof Admin>>(ModalToOpen.GesAdmin, {
			gesUrl,
			link: { page: Page.USERS },
			onClose: () => {
				ModalToOpenService.removeModal(id);
				void onReloadAccess();
			},
		});
	};
	const {
		allEditorSeatsOccupied,
		canChooseCloudEditorRole,
		getEditorRoleState,
		getInviteRoleState,
		inviteSeatLimit,
		showManagedHint,
	} = editorRoleStates({
		allOrganizationMembers,
		canAssignEditorSeats,
		canManageCloudEditors,
		draftUsers,
		editorSeats,
		foundMembers: searchResults.organization,
		isCloud,
		onAddSeats: () => openOrganizationSettings(GesCloudOrgSettingsPage.BILLING),
		query,
	});
	const fixedRoleLabel = (user: DraftAccessUser) => {
		if (isCurrentOwnerRow(user, currentUserEmail)) return t("catalog.share.share-toggle.access.owner");
		if (user.isAdministrator) return t("catalog.share.share-toggle.access.administrator");
		return undefined;
	};
	const memberRoleControl = (user: DraftAccessUser) => (
		<AccessRoleControl
			editing={rowEditing}
			fixedLabel={fixedRoleLabel(user)}
			getRoleState={(value) => (value === "reader" ? { disabled: false } : getEditorRoleState(user.value))}
			onChange={(nextRole) => updateRole(user.value, nextRole)}
			role={user.role}
			showManagedHint={showManagedHint}
			value={user.value}
		/>
	);
	const userCaption = ({ value: email, role, readerReason }: DraftAccessUser) => {
		if (role === "reader" && readerReason === "no-seat")
			return t("catalog.share.share-toggle.access.added-as-reader-without-seat");
		if (role === "reader" && readerReason === "organization-reader" && isCloud)
			return t("catalog.share.share-toggle.access.added-as-reader-not-organization-editor");
		if (draftEmails.has(normalizeEmail(email))) return t("catalog.share.share-toggle.access.draft-caption");
		if (membersByEmail.get(normalizeEmail(email))?.type === "invite")
			return t("catalog.share.share-toggle.access.pending-invitation");
		return undefined;
	};

	return (
		<>
			<fieldset className="min-w-0 w-full space-y-4" disabled={membersError}>
				{!isCurrentUserCatalogEditor && canEditAccess && (
					<InviteField
						disabled={isOffline || isSaving}
						isOffline={isOffline}
						onKeyDown={handleSearchKeyDown}
						onQueryChange={setQuery}
						placeholder={t(
							hasAccessSections
								? "catalog.share.share-toggle.access.ges-invite-placeholder"
								: "catalog.share.share-toggle.access.invite-placeholder",
						)}
						query={query}
						roleControl={
							<OfflineTooltip disabled={isOffline}>
								<RoleSelect
									ariaLabel={t("catalog.share.share-toggle.access.invite-role")}
									className="hover:!bg-transparent"
									disabled={isOffline || isSaving}
									getRoleState={getInviteRoleState}
									onOpenChange={setIsRoleSelectOpen}
									onRoleChange={setSelectedRole}
									open={isRoleSelectOpen}
									role={isCloud && !canChooseCloudEditorRole ? "reader" : role}
									seatLimit={inviteSeatLimit}
									showManagedHint={showManagedHint}
								/>
							</OfflineTooltip>
						}
					/>
				)}
				{!isCloud && allEditorSeatsOccupied && !isCurrentUserCatalogEditor && (
					<p className="text-xs text-muted-foreground">
						{t("catalog.share.share-toggle.access.editors-license-note")}
					</p>
				)}
				<ScrollShadowContainer className="-mx-2 max-h-72 overflow-x-hidden px-2" ref={scrollContainerRef}>
					{query ? (
						<div className="space-y-2">
							{directoryError && (
								<p className="text-sm" role="alert">
									{t("catalog.share.member-search-error")}
								</p>
							)}
							<GroupSearchResults
								accessGroups={foundGroupRows}
								onAdd={addGroup}
								results={groupResults}
								rowEditing={groupRowEditing}
							/>
							<UserSearchResults
								invitations={queryInvitations}
								onAddMember={(member) => addMembers([member])}
								onInvite={(email) => addInvitations([email])}
								organizationMembers={searchResults.organization}
								participants={searchResults.catalog}
								roleControlOf={memberRoleControl}
							/>
							<GuestSearchResults
								accessGuests={foundGuestRows}
								newGuest={newGuest}
								onAdd={addGuest}
								results={guestResults}
								rowEditing={guestRowEditing}
							/>
							{blockedGuestEmail && (
								<p
									className="py-2 text-xs text-status-error"
									data-testid="guest-domain-blocked"
									role="alert"
								>
									{t("enterprise.admin.guests.errors.domain-not-allowed")}
								</p>
							)}
							{!hasSearchResults && isDirectoryPending && (
								<p className="py-2 text-xs text-muted-foreground" role="status">
									{t("loading")}
								</p>
							)}
							{!hasSearchResults && !isDirectoryPending && !directoryError && (
								<p className="py-2 text-xs text-muted-foreground">
									{t("catalog.share.share-toggle.access.no-results")}
								</p>
							)}
						</div>
					) : (
						<div className="space-y-2">
							{hasAccessSections && <GroupAccessSection rowEditing={groupRowEditing} rows={groupRows} />}
							<UserAccessSection
								captionOf={userCaption}
								draftEmails={draftEmails}
								isLoading={isMemberNamesPending || isMembersPending}
								roleControlOf={memberRoleControl}
								users={users}
							/>
							{hasAccessSections && <GuestAccessSection rowEditing={guestRowEditing} rows={guestRows} />}
						</div>
					)}
				</ScrollShadowContainer>
				{canManageCloudEditors && (isCloud || gesUrl) && (
					<button
						className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
						onClick={openUserSettings}
						type="button"
					>
						<Icon className="size-4" icon="users-round" />
						{t(
							isCloud
								? "catalog.share.share-toggle.access.manage-members"
								: "catalog.share.share-toggle.access.manage-workspace-users",
						)}
						<Icon className="size-3" icon="arrow-up-right" />
					</button>
				)}
				<div className="flex min-w-0 flex-wrap flex-col items-center justify-between gap-2">
					<Button
						className="text-xs p-2 w-full"
						onClick={() => void onCopy()}
						startIcon={isCopied ? "check" : "link"}
					>
						{t("catalog.share.share-toggle.access.copy-link")}
					</Button>
					{!isCurrentUserCatalogEditor && canEditAccess && hasDrafts && (
						<SendInvitationsButton
							disabled={isOffline || isSavingDrafts || isSaving}
							draftCount={draftCount}
							isLoading={isCheckNotificationsEnabledPending}
							onClick={() => void saveDrafts()}
							saveOnly={saveOnly}
						/>
					)}
				</div>
			</fieldset>
			<UnsentInvitationsDialog
				canSend={!isOffline && !isSaving}
				count={draftCount}
				isSending={isSavingDrafts}
				onDiscard={() => {
					clearDrafts();
					onCloseRequestResolved(true);
				}}
				onDismiss={() => onCloseRequestResolved(false)}
				onSend={() => void saveDrafts().then(onCloseRequestResolved)}
				open={isCloseRequested && hasDrafts}
				saveOnly={saveOnly}
			/>
		</>
	);
};
