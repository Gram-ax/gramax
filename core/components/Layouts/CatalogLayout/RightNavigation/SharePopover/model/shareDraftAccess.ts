import validateEmail from "@core/utils/validateEmail";
import type { RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import type { ClientAccessUser } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import { normalizeEmail } from "./normalizeEmail";
import type { CloudInvitation } from "./shareAccessSave";
import { editorRoleAvailability, isOrganizationMember } from "./shareEditorRoles";

export type DraftAccessUser = ClientAccessUser & {
	name?: string;
	isAdministrator?: boolean;
	/** An email new to the organization: sending invites it. */
	isInvitation?: boolean;
	/** Why a person asked for as an editor or owner was drafted as a reader. */
	readerReason?: "no-seat" | "organization-reader";
};

export const isCurrentOwnerRow = (user: ClientAccessUser, currentUserEmail: string | undefined) =>
	user.role === "catalogOwner" &&
	Boolean(currentUserEmail) &&
	normalizeEmail(user.value) === normalizeEmail(currentUserEmail ?? "");

/** Sets the role of the matching drafts, or drops them on "remove". */
export const changeDraftRole = <T extends { role: RoleId }>(
	drafts: T[],
	isTarget: (draft: T) => boolean,
	role: RoleId | "remove",
): T[] =>
	role === "remove"
		? drafts.filter((draft) => !isTarget(draft))
		: drafts.map((draft) => (isTarget(draft) ? { ...draft, role } : draft));

export const uniqueByEmail = <T extends { value: string }>(users: T[]) => {
	const emails = new Set<string>();
	return users.filter((user) => {
		const email = normalizeEmail(user.value);
		if (emails.has(email)) return false;
		emails.add(email);
		return true;
	});
};

export const defaultRoleForNewMember = ({
	canManageEditorSeats,
	seats,
}: {
	canManageEditorSeats: boolean;
	seats: { count: number; editors: string[] } | null;
}): RoleId => (canManageEditorSeats && hasFreeEditorSeat(seats) ? "editor" : "reader");

/** Treat unsaved editor assignments as occupied seats, excluding the user currently being edited. */
export const seatsWithDrafts = (
	seats: { count: number; editors: string[] } | null,
	drafts: DraftAccessUser[],
	excludeEmail?: string,
) => {
	if (!seats) return null;
	const editors = new Map(seats.editors.map((email) => [normalizeEmail(email), email]));
	for (const draft of drafts) {
		const email = normalizeEmail(draft.value);
		if (email === normalizeEmail(excludeEmail ?? "")) continue;
		if (draft.role === "editor" || draft.role === "catalogOwner") editors.set(email, draft.value);
	}
	return { ...seats, editors: [...editors.values()] };
};

/** Never below zero: an organization can have more editors than seats. */
export const freeEditorSeats = (seats: { count: number; editors: string[] }) =>
	Math.max(seats.count - seats.editors.length, 0);

export const hasFreeEditorSeat = (seats: { count: number; editors: string[] } | null) =>
	Boolean(seats && freeEditorSeats(seats) > 0);

export const addEditorSeats = (seats: { count: number; editors: string[] }, emails: string[]) => {
	const editors = new Map(seats.editors.map((email) => [normalizeEmail(email), email]));
	for (const email of emails) {
		const key = normalizeEmail(email);
		if (!editors.has(key)) editors.set(key, email.trim());
	}
	return { ...seats, editors: [...editors.values()] };
};

/** Resolve exact entries; a single partial email may select the first available search result. */
export const resolveOrganizationMembers = (
	input: string,
	members: GesCloudMember[],
	searchResults: GesCloudMember[] = members,
) => {
	const byEmail = new Map(members.map((member) => [normalizeEmail(member.email), member]));
	const byName = new Map<string, GesCloudMember[]>();
	for (const member of members) {
		const name = member.name?.trim().replace(/\s+/g, " ").toLowerCase();
		if (!name) continue;
		const matches = byName.get(name);
		if (matches) matches.push(member);
		else byName.set(name, [member]);
	}
	const found = new Map<string, GesCloudMember>();
	for (const part of input.split(/[,;]/)) {
		const key = part.trim().replace(/\s+/g, " ").toLowerCase();
		if (!key) continue;
		const named = byName.get(key);
		const member = byEmail.get(key.replace(/\s/g, "")) ?? (named?.length === 1 ? named[0] : undefined);
		if (member) found.set(normalizeEmail(member.email), member);
	}
	if (found.size || /[,;]/.test(input)) return [...found.values()];
	const query = normalizeEmail(input);
	if (!query || /\s/.test(query)) return [];
	const match = searchResults.find((member) => normalizeEmail(member.email).includes(query));
	return match ? [match] : [];
};

export const appendDraftMembers = ({
	drafts,
	additions,
	participants,
	members,
	role,
	seats,
	canAssignEditorSeats,
}: {
	drafts: DraftAccessUser[];
	additions: GesCloudMember[];
	participants: DraftAccessUser[];
	members: GesCloudMember[];
	role: RoleId;
	seats: { count: number; editors: string[] } | null;
	canAssignEditorSeats: boolean;
}) => {
	const result = [...drafts];
	const existing = new Set([...participants, ...drafts].map((user) => normalizeEmail(user.value)));
	const organization = new Map(members.map((member) => [normalizeEmail(member.email), member]));
	for (const addition of additions) {
		const key = normalizeEmail(addition.email);
		const member = organization.get(key);
		if (!member || existing.has(key)) continue;
		existing.add(key);
		result.push({
			value: member.email,
			...draftRoleForMember({
				selectedRole: role,
				member,
				members,
				seats: seatsWithDrafts(seats, result),
				canAssignEditorSeats,
			}),
			name: member.name,
			isAdministrator: Boolean(member.isAdmin || member.isOwner),
		});
	}
	return result;
};

export const searchMembers = ({
	query,
	organizationMembers,
	directoryMembers = [],
	participants,
}: {
	query: string;
	organizationMembers: GesCloudMember[];
	directoryMembers?: GesCloudMember[];
	participants: DraftAccessUser[];
}) => {
	const terms = query.split(/[,;]/).map(normalizeEmail).filter(Boolean);
	const matches = (value: string) => !terms.length || terms.some((term) => value.toLowerCase().includes(term));
	const participantEmails = new Set(participants.map((participant) => normalizeEmail(participant.value)));
	const administrators = new Set(
		organizationMembers
			.filter((member) => member.isAdmin || member.isOwner)
			.map((member) => normalizeEmail(member.email)),
	);
	const found = new Map<string, GesCloudMember>();
	for (const member of [
		...organizationMembers.filter((member) => matches(`${member.name ?? ""} ${member.email}`)),
		...directoryMembers,
	]) {
		const email = normalizeEmail(member.email);
		if (
			email &&
			!participantEmails.has(email) &&
			!administrators.has(email) &&
			!member.isAdmin &&
			!member.isOwner &&
			!found.has(email)
		)
			found.set(email, member);
	}
	return {
		organization: [...found.values()],
		catalog: participants.filter((participant) => matches(`${participant.name ?? ""} ${participant.value}`)),
	};
};

export const draftRoleForMember = ({
	selectedRole,
	member,
	members,
	seats,
	canAssignEditorSeats,
}: {
	selectedRole: RoleId;
	member: GesCloudMember;
	members: GesCloudMember[];
	seats: { count: number; editors: string[] } | null;
	canAssignEditorSeats: boolean;
}): Pick<DraftAccessUser, "role" | "readerReason"> => {
	if (selectedRole === "reader") return { role: "reader" };
	const availability = editorRoleAvailability({
		email: member.email,
		members,
		seats,
		canAssignEditorSeats,
	});
	if (availability === "existing" || availability === "available") return { role: selectedRole };
	return { role: "reader", readerReason: availability === "full" ? "no-seat" : "organization-reader" };
};

export const promotedEmails = ({
	users,
	draftEmails,
	members,
	seats,
}: {
	users: ClientAccessUser[];
	draftEmails: Set<string>;
	members: GesCloudMember[];
	seats: { count: number; editors: string[] } | null;
}): string[] =>
	users.flatMap((user) => {
		if (!draftEmails.has(normalizeEmail(user.value))) return [];
		if (user.role !== "editor" && user.role !== "catalogOwner") return [];
		if (seats?.editors.some((email) => normalizeEmail(email) === normalizeEmail(user.value))) return [];
		return isOrganizationMember(members, user.value) ? [user.value] : [];
	});

/** Valid emails of the input that belong to no one in the organization or among the participants. */
export const invitationEmails = ({
	input,
	members,
	participants,
}: {
	input: string;
	members: GesCloudMember[];
	participants: DraftAccessUser[];
}) => {
	const known = new Set(
		[...members.map((member) => member.email), ...participants.map((user) => user.value)].map(normalizeEmail),
	);
	const emails = new Set<string>();
	for (const part of input.split(/[,;]/)) {
		const email = normalizeEmail(part);
		if (validateEmail(email) && !known.has(email)) emails.add(email);
	}
	return [...emails];
};

/** An invitation as an editor or owner takes a free seat; without one it is a reader. */
export const appendInvitationDrafts = ({
	drafts,
	emails,
	role,
	seats,
}: {
	drafts: DraftAccessUser[];
	emails: string[];
	role: RoleId;
	seats: { count: number; editors: string[] } | null;
}) => {
	const result = [...drafts];
	for (const email of emails) {
		if (result.some((draft) => normalizeEmail(draft.value) === email)) continue;
		const needsReaderRole = role !== "reader" && !hasFreeEditorSeat(seatsWithDrafts(seats, result));
		result.push({
			value: email,
			role: needsReaderRole ? "reader" : role,
			isInvitation: true,
			...(seats && needsReaderRole && { readerReason: "no-seat" as const }),
		});
	}
	return result;
};

export const draftInvitations = (drafts: DraftAccessUser[]): CloudInvitation[] =>
	drafts
		.filter((draft) => draft.isInvitation)
		.map(({ value, role }) => ({ email: value, workspaceRole: role === "reader" ? "reader" : "editor" }));
