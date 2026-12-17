import type { GroupRowEditing } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/components/GroupAccessSection";
import type { GuestRowEditing } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/components/GuestAccessSection";
import type {
	AccessRowEditing,
	SaveRow,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useAccessRowSave";
import { useAccessUsers } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useAccessUsers";
import { useConfigurableResources } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useConfigurableResources";
import { useDirectorySearch } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useDirectorySearch";
import { usePendingShareNotification } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/usePendingShareNotification";
import { clearSearchOnEscape } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/clearSearchOnEscape";
import { normalizeEmail } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/normalizeEmail";
import {
	applyCatalogAccessChanges,
	draftAccessChanges,
	memberRoleChange,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessChanges";
import { showAccessSaveError } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessErrors";
import {
	CloudInvitationError,
	type SaveAccess,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessSave";
import {
	appendDraftMembers,
	appendInvitationDrafts,
	changeDraftRole,
	type DraftAccessUser,
	defaultRoleForNewMember,
	draftInvitations,
	invitationEmails,
	promotedEmails,
	resolveOrganizationMembers,
	searchMembers,
	seatsWithDrafts,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareDraftAccess";
import {
	type EditorSeats,
	isOrganizationMember,
	occupiesEditorSeat,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareEditorRoles";
import {
	accessGroupsOf,
	exactGroup,
	type GroupCandidate,
	type GroupDraft,
	groupAccessRows,
	groupKey,
	isGuestDomainAllowed,
	knownGuests,
	localGroupCandidates,
	newGuestEmail,
	searchAccessGuests,
	searchGroupCandidates,
	searchGroups,
	searchGuests,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareGroupAccess";
import type { RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import type { GroupsSettings } from "@ext/enterprise/components/admin/settings/groups/types/GroupsComponentTypes";
import type { GuestsSettings } from "@ext/enterprise/components/admin/settings/guests/types/GuestsComponent";
import type {
	ClientAccess,
	ClientAccessUser,
	ResourcesSettings,
} from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import type { searchGroupInfo } from "@ext/enterprise/EnterpriseService";
import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import { type KeyboardEvent, useEffect, useMemo, useState } from "react";

/** The invite flow of the access list: the search, the drafts it adds, their roles, and sending them. */
export const useAccessInvitations = ({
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
	notifyInvitations,
	onAccessChange,
	onItemAdded,
	onUnsentInvitationsChange,
	organizationMembers,
	rowEditing,
	saveRow,
	searchEnterpriseGroups,
	searchOrganizationMembers,
}: {
	access: ClientAccess | null;
	canAssignEditorSeats: boolean;
	canInviteByEmail: boolean;
	canManageCloudEditors: boolean;
	currentUserEmail?: string;
	editorSeats: EditorSeats;
	enterpriseGroups: GroupsSettings;
	guestsSettings?: GuestsSettings | null;
	hasAccessSections: boolean;
	isCurrentCatalogOwner: boolean;
	loadConfigurableResources?: () => Promise<ResourcesSettings[]>;
	lookupMemberNames?: (emails: string[]) => Promise<Array<{ email: string; name: string }>>;
	notifyInvitations: boolean;
	onAccessChange: SaveAccess;
	onItemAdded?: (scrollKey: string) => void;
	onUnsentInvitationsChange: (hasUnsentInvitations: boolean) => void;
	organizationMembers: GesCloudMember[];
	rowEditing: AccessRowEditing;
	saveRow: SaveRow;
	searchEnterpriseGroups?: (query: string) => Promise<searchGroupInfo[]>;
	searchOrganizationMembers?: (query: string) => Promise<Array<{ email: string; name: string }>>;
}) => {
	const [selectedRole, setSelectedRole] = useState<RoleId | null>(null);
	const [query, setQuery] = useState("");
	const {
		results: directoryResults,
		error: directoryError,
		isPending: isDirectoryPending,
	} = useDirectorySearch(query, searchOrganizationMembers);
	const directoryMembers = useMemo(
		() =>
			directoryResults.map(
				({ email, name }): GesCloudMember => ({ email, name, type: "user", aiAgentAccess: false }),
			),
		[directoryResults],
	);
	const { results: ssoGroups } = useDirectorySearch(hasAccessSections ? query : "", searchEnterpriseGroups);
	const [selectedDirectoryMembers, setSelectedDirectoryMembers] = useState<GesCloudMember[]>([]);
	const [draftUsers, setDraftUsers] = useState<DraftAccessUser[]>([]);
	const [groupDrafts, setGroupDrafts] = useState<GroupDraft[]>([]);
	const [guestDrafts, setGuestDrafts] = useState<ClientAccessUser[]>([]);
	const pendingNotification = usePendingShareNotification();
	const configurableResources = useConfigurableResources(hasAccessSections, loadConfigurableResources);
	const [isSavingDrafts, setIsSavingDrafts] = useState(false);
	const allOrganizationMembers = useMemo(() => {
		const members = new Map(organizationMembers.map((member) => [normalizeEmail(member.email), member]));
		for (const member of [...selectedDirectoryMembers, ...directoryMembers])
			if (!members.has(normalizeEmail(member.email))) members.set(normalizeEmail(member.email), member);
		return [...members.values()];
	}, [organizationMembers, directoryMembers, selectedDirectoryMembers]);
	const { draftEmails, isCurrentUserCatalogEditor, isMemberNamesPending, membersByEmail, users } = useAccessUsers({
		access,
		canManageCloudEditors,
		currentUserEmail,
		draftUsers,
		hasAccessSections,
		isCurrentCatalogOwner,
		lookupMemberNames,
		organizationMembers,
	});
	const searchResults = useMemo(
		() =>
			searchMembers({
				query,
				organizationMembers: isCurrentUserCatalogEditor ? [] : allOrganizationMembers,
				directoryMembers: [],
				participants: users,
			}),
		[query, isCurrentUserCatalogEditor, allOrganizationMembers, users],
	);
	const queryInvitations = useMemo(
		() =>
			canInviteByEmail
				? invitationEmails({ input: query, members: allOrganizationMembers, participants: users })
				: [],
		[canInviteByEmail, query, allOrganizationMembers, users],
	);
	const accessGroups = useMemo(
		() => (access && hasAccessSections ? accessGroupsOf(access, enterpriseGroups) : []),
		[access, hasAccessSections, enterpriseGroups],
	);
	const groupCandidates = useMemo(
		() => localGroupCandidates(enterpriseGroups, configurableResources ?? []),
		[enterpriseGroups, configurableResources],
	);
	const takenGroups = [...accessGroups, ...groupDrafts];
	const groupResults = hasAccessSections
		? searchGroupCandidates({ query, candidates: groupCandidates, ssoGroups, taken: takenGroups })
		: [];
	const accessGuests = hasAccessSections ? (access?.externalUsers ?? []).filter((guest) => !guest.disabled) : [];
	const guests = useMemo(() => knownGuests(configurableResources ?? []), [configurableResources]);
	// A person of the organization is added as a user, never as an external reader.
	const takenGuests = [
		...accessGuests,
		...guestDrafts,
		...users,
		...allOrganizationMembers.map(({ email }) => ({ value: email })),
	].map((guest) => guest.value);
	const allGuestResults = hasAccessSections ? searchGuests({ query, guests, taken: takenGuests }) : [];
	const guestResults = allGuestResults.filter((email) => isGuestDomainAllowed(email, guestsSettings));
	// Until the directory answers, an employee known only to SSO looks like a new email.
	const canAddNewGuest = hasAccessSections && !isDirectoryPending && !directoryError;
	const rawNewGuest = canAddNewGuest ? newGuestEmail({ query, guests, taken: takenGuests }) : null;
	const disallowedExistingGuest = canAddNewGuest
		? (allGuestResults.find(
				(email) =>
					normalizeEmail(email) === normalizeEmail(query) && !isGuestDomainAllowed(email, guestsSettings),
			) ?? null)
		: null;
	const blockedGuestEmail =
		(rawNewGuest && !isGuestDomainAllowed(rawNewGuest, guestsSettings) ? rawNewGuest : null) ??
		disallowedExistingGuest;
	const newGuest = rawNewGuest && !blockedGuestEmail ? rawNewGuest : null;
	const groupRows = groupAccessRows(groupDrafts, accessGroups);
	const guestRows = [...guestDrafts, ...accessGuests];
	const foundGroupRows = searchGroups(query, groupRows);
	const foundGuestRows = searchAccessGuests(query, guestRows);
	const groupRowEditing: GroupRowEditing = {
		drafts: groupDrafts,
		editing: rowEditing,
		onDraftsChange: setGroupDrafts,
		saveRow,
	};
	const guestRowEditing: GuestRowEditing = {
		access,
		drafts: guestDrafts,
		editing: rowEditing,
		onDraftsChange: setGuestDrafts,
		saveRow,
	};
	const hasUserResults =
		searchResults.organization.length > 0 || queryInvitations.length > 0 || searchResults.catalog.length > 0;
	const hasGroupResults = groupResults.length > 0 || foundGroupRows.length > 0;
	const hasGuestResults =
		guestResults.length > 0 || Boolean(newGuest) || Boolean(blockedGuestEmail) || foundGuestRows.length > 0;
	const hasSearchResults = hasUserResults || hasGroupResults || hasGuestResults;
	const role =
		selectedRole ??
		defaultRoleForNewMember({
			canManageEditorSeats: canManageCloudEditors,
			seats: seatsWithDrafts(editorSeats, draftUsers),
		});
	const draftCount = draftUsers.length + groupDrafts.length + guestDrafts.length;
	const hasDrafts = draftCount > 0;
	useEffect(() => onUnsentInvitationsChange(hasDrafts), [hasDrafts, onUnsentInvitationsChange]);
	useEffect(() => () => onUnsentInvitationsChange(false), [onUnsentInvitationsChange]);
	const updateRole = (email: string, nextRole: RoleId | "remove") => {
		if (!access) return;
		if (draftEmails.has(normalizeEmail(email))) {
			setDraftUsers((current) =>
				changeDraftRole(current, (user) => normalizeEmail(user.value) === normalizeEmail(email), nextRole),
			);
			return;
		}
		const takesEditorSeat =
			canAssignEditorSeats &&
			(nextRole === "editor" || nextRole === "catalogOwner") &&
			!occupiesEditorSeat(editorSeats, email) &&
			isOrganizationMember(allOrganizationMembers, email);
		void saveRow(
			{ value: email, role: nextRole },
			[memberRoleChange(access, email, nextRole)],
			takesEditorSeat ? [email] : undefined,
		);
	};
	const clearDrafts = () => {
		pendingNotification.clear();
		setDraftUsers([]);
		setGroupDrafts([]);
		setGuestDrafts([]);
	};
	const addMembers = (members: GesCloudMember[]) => {
		if (isCurrentUserCatalogEditor) return;
		setSelectedDirectoryMembers((current) => [...current, ...members]);
		setDraftUsers((current) =>
			appendDraftMembers({
				drafts: current,
				additions: members,
				participants: users,
				members: allOrganizationMembers,
				role,
				seats: editorSeats,
				canAssignEditorSeats,
			}),
		);
		if (members[0]) onItemAdded?.(`user:${normalizeEmail(members[0].email)}`);
		setQuery("");
	};
	const addInvitations = (emails: string[]) => {
		setDraftUsers((current) => appendInvitationDrafts({ drafts: current, emails, role, seats: editorSeats }));
		if (emails[0]) onItemAdded?.(`user:${normalizeEmail(emails[0])}`);
		setQuery("");
	};
	const addGroup = ({ id, name, source }: GroupCandidate) => {
		setGroupDrafts((current) => [...current, { id, name, source, role }]);
		onItemAdded?.(`group:${groupKey({ id, source })}`);
		setQuery("");
	};
	const addGuest = (email: string) => {
		setGuestDrafts((current) => [...current, { value: email, role: "reader" }]);
		onItemAdded?.(`guest:${normalizeEmail(email)}`);
		setQuery("");
	};
	// Enter takes the first exact match in the order of the sections.
	const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (clearSearchOnEscape(event, query, () => setQuery(""))) return;
		if (event.key !== "Enter") return;
		event.preventDefault();
		const group = exactGroup(query, groupResults);
		if (group) return addGroup(group);
		// A single new email is not a partial search: it must not pick a member whose email contains it.
		const isSingleInvitation = queryInvitations.length > 0 && !/[,;]/.test(query);
		const matches = isSingleInvitation
			? []
			: resolveOrganizationMembers(query, allOrganizationMembers, searchResults.organization);
		if (matches.length) addMembers(matches);
		if (queryInvitations.length) addInvitations(queryInvitations);
		if (matches.length || queryInvitations.length) return;
		const guest = guestResults.find((email) => normalizeEmail(email) === normalizeEmail(query)) ?? newGuest;
		if (guest) addGuest(guest);
	};
	const saveDrafts = async () => {
		if (!access || !hasDrafts) return false;
		const plannedSeats = seatsWithDrafts(editorSeats, draftUsers);
		if (
			plannedSeats &&
			editorSeats &&
			plannedSeats.editors.length > Math.max(editorSeats.count, editorSeats.editors.length)
		) {
			showAccessSaveError();
			return false;
		}
		setIsSavingDrafts(true);
		try {
			const changes = draftAccessChanges({ users: draftUsers, groups: groupDrafts, guests: guestDrafts });
			const hasDirectRecipients = draftUsers.length > 0 || guestDrafts.length > 0;
			const notify = notifyInvitations && hasDirectRecipients;
			const shareNotification = notify ? pendingNotification.next(JSON.stringify(changes)) : undefined;
			await onAccessChange(
				applyCatalogAccessChanges(access, changes),
				promotedEmails({
					users: draftUsers,
					draftEmails,
					members: allOrganizationMembers,
					seats: editorSeats,
				}),
				draftInvitations(draftUsers),
				shareNotification,
				notify,
			);
			clearDrafts();
			return true;
		} catch (error) {
			pendingNotification.onError(error);
			if (error instanceof CloudInvitationError && error.accessSaved) {
				const notInvited = new Set(error.notInvited.map(normalizeEmail));
				setDraftUsers((current) => current.filter((user) => notInvited.has(normalizeEmail(user.value))));
			}
			showAccessSaveError(error);
			return false;
		} finally {
			setIsSavingDrafts(false);
		}
	};

	return {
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
	};
};
