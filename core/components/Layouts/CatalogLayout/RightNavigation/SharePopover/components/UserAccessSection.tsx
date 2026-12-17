import { normalizeEmail } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/normalizeEmail";
import type { DraftAccessUser } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareDraftAccess";
import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import t from "@ext/localization/locale/translate";
import type { ReactNode } from "react";
import { AccessUserRow, AccessUserRowSkeleton } from "./AccessRow";
import { AccessSection } from "./AccessSection";
import { DraftBadge } from "./DraftBadge";

const userKey = (user: DraftAccessUser) => normalizeEmail(user.value);

export const UserAccessSection = ({
	captionOf,
	draftEmails,
	isLoading = false,
	roleControlOf,
	users,
}: {
	captionOf: (user: DraftAccessUser) => ReactNode;
	draftEmails: ReadonlySet<string>;
	isLoading?: boolean;
	roleControlOf: (user: DraftAccessUser) => ReactNode;
	users: DraftAccessUser[];
}) =>
	isLoading && !users.length ? (
		<section>
			<AccessUserRowSkeleton />
		</section>
	) : (
		<AccessSection
			getKey={userKey}
			renderRow={(user) =>
				isLoading ? (
					<AccessUserRowSkeleton />
				) : (
					<AccessUserRow
						badges={draftEmails.has(normalizeEmail(user.value)) && <DraftBadge />}
						caption={captionOf(user)}
						roleControl={roleControlOf(user)}
						scrollKey={`user:${userKey(user)}`}
						user={user}
					/>
				)
			}
			rows={users}
			title={t("catalog.share.share-toggle.access.users")}
		/>
	);

export const UserSearchResults = ({
	invitations,
	onAddMember,
	onInvite,
	organizationMembers,
	participants,
	roleControlOf,
}: {
	invitations: string[];
	onAddMember: (member: GesCloudMember) => void;
	onInvite: (email: string) => void;
	organizationMembers: GesCloudMember[];
	participants: DraftAccessUser[];
	roleControlOf: (user: DraftAccessUser) => ReactNode;
}) => (
	<>
		<AccessSection
			getKey={(member) => `${member.type}-${member.id ?? member.email}`}
			renderRow={(member) => (
				<AccessUserRow onClick={() => onAddMember(member)} user={{ name: member.name, value: member.email }} />
			)}
			rows={organizationMembers}
			title={t("catalog.share.share-toggle.access.organization")}
		/>
		<AccessSection
			getKey={(email) => email}
			renderRow={(email) => (
				<AccessUserRow
					caption={t("catalog.share.share-toggle.access.invite-to-organization")}
					onClick={() => onInvite(email)}
					user={{ value: email }}
				/>
			)}
			rows={invitations}
			title={t("catalog.share.share-toggle.access.outside-organization")}
		/>
		<AccessSection
			getKey={userKey}
			renderRow={(user) => <AccessUserRow roleControl={roleControlOf(user)} user={user} />}
			rows={participants}
			title={t("catalog.share.share-toggle.access.participants")}
		/>
	</>
);
