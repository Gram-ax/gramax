import { useMemberNames } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useMemberNames";
import { normalizeEmail } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/normalizeEmail";
import {
	type DraftAccessUser,
	isCurrentOwnerRow,
	uniqueByEmail,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareDraftAccess";
import type { RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import type { ClientAccess } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import { useCallback, useMemo } from "react";

/** The people in the access list: saved rows and drafts, the current owner and the administrators, in display order. */
export const useAccessUsers = ({
	access,
	canManageCloudEditors,
	currentUserEmail,
	draftUsers,
	hasAccessSections,
	isCurrentCatalogOwner,
	lookupMemberNames,
	organizationMembers,
}: {
	access: ClientAccess | null;
	canManageCloudEditors: boolean;
	currentUserEmail?: string;
	draftUsers: DraftAccessUser[];
	hasAccessSections: boolean;
	isCurrentCatalogOwner: boolean;
	lookupMemberNames?: (emails: string[]) => Promise<Array<{ email: string; name: string }>>;
	organizationMembers: GesCloudMember[];
}) => {
	const membersByEmail = useMemo(
		() => new Map(organizationMembers.map((member) => [normalizeEmail(member.email), member])),
		[organizationMembers],
	);
	const { memberNames, isPending: isMemberNamesPending } = useMemberNames({
		access,
		currentUserEmail,
		lookupMemberNames,
		organizationMembers,
	});
	// The organization knows a member's name; SSO names the rest.
	const nameOf = useCallback(
		(email: string) => membersByEmail.get(normalizeEmail(email))?.name ?? memberNames.get(normalizeEmail(email)),
		[membersByEmail, memberNames],
	);
	const persistedUsers = useMemo(
		() =>
			[...(access?.users ?? []), ...(hasAccessSections ? [] : (access?.externalUsers ?? []))]
				.filter((user) => !user.disabled)
				.map((user) => {
					const member = membersByEmail.get(normalizeEmail(user.value));
					return {
						...user,
						isAdministrator:
							user.role === "workspaceOwner" ||
							Boolean(member?.type === "user" && (member.isAdmin || member.isOwner)),
						name: nameOf(user.value),
					};
				}),
		[access, hasAccessSections, membersByEmail, nameOf],
	);
	const draftEmails = useMemo(() => new Set(draftUsers.map((user) => normalizeEmail(user.value))), [draftUsers]);
	const users = useMemo(() => {
		const isCurrentOwner = (user: DraftAccessUser) => isCurrentOwnerRow(user, currentUserEmail);
		const priorityOf = (user: DraftAccessUser) => {
			if (isCurrentOwner(user)) return 0;
			if (user.isAdministrator) return 1;
			if (draftEmails.has(normalizeEmail(user.value))) return 2;
			return 3;
		};
		const combinedUsers = [...persistedUsers, ...draftUsers];
		const currentOwner =
			combinedUsers.find(isCurrentOwner) ??
			(isCurrentCatalogOwner && currentUserEmail
				? {
						value: currentUserEmail,
						role: "catalogOwner" as RoleId,
						isAdministrator: false,
						name: nameOf(currentUserEmail),
					}
				: undefined);
		const accessUsers = uniqueByEmail(currentOwner ? [currentOwner, ...combinedUsers] : combinedUsers).filter(
			(user) => !user.disabled,
		);
		const accessEmails = new Set(accessUsers.map((user) => normalizeEmail(user.value)));
		return accessUsers
			.concat(
				organizationMembers
					.filter((member) => member.type === "user" && (member.isOwner || member.isAdmin))
					.filter((member) => !accessEmails.has(normalizeEmail(member.email)))
					.map((member) => ({
						value: member.email,
						role: "workspaceOwner" as RoleId,
						isAdministrator: true,
						name: nameOf(member.email),
					})),
			)
			.sort((left, right) => priorityOf(left) - priorityOf(right) || left.value.localeCompare(right.value));
	}, [persistedUsers, draftUsers, draftEmails, organizationMembers, currentUserEmail, isCurrentCatalogOwner, nameOf]);
	const isCurrentUserCatalogEditor =
		users.some(
			(user) => normalizeEmail(user.value) === normalizeEmail(currentUserEmail ?? "") && user.role === "editor",
		) && !canManageCloudEditors;

	return { draftEmails, isCurrentUserCatalogEditor, isMemberNamesPending, membersByEmail, users };
};
