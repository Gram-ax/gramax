import validateEmail from "@core/utils/validateEmail";
import type { RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import type { GroupsSettings } from "@ext/enterprise/components/admin/settings/groups/types/GroupsComponentTypes";
import type { GuestsSettings } from "@ext/enterprise/components/admin/settings/guests/types/GuestsComponent";
import type {
	ClientAccess,
	ClientAccessGroup,
	ResourcesSettings,
} from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import type { searchGroupInfo } from "@ext/enterprise/EnterpriseService";
import { normalizeEmail } from "./normalizeEmail";

export type AccessGroup = { id: string; name: string; source: GroupSource; role: RoleId; isArchived: boolean };
export type GroupCandidate = Omit<AccessGroup, "role" | "isArchived">;
export type GroupDraft = Omit<AccessGroup, "isArchived">;

export const groupKey = (group: { id: string; source: GroupSource }) => `${group.source}:${group.id}`;

const groupName = (id: string, groups: GroupsSettings) => groups[id]?.name || id;

const isArchivedGroup = (id: string, source: GroupSource, groups: GroupsSettings) =>
	source === GroupSource.GX_GROUPS && groups[id]?.archived === true;

const toAccessGroups = (entries: ClientAccessGroup[] | undefined, source: GroupSource, groups: GroupsSettings) =>
	(entries ?? [])
		.filter((entry) => !entry.disabled)
		.map((entry) => ({
			id: entry.id,
			name: source === GroupSource.GX_GROUPS ? groupName(entry.id, groups) : entry.name || entry.id,
			source,
			role: entry.role,
			isArchived: isArchivedGroup(entry.id, source, groups),
		}));

export const accessGroupsOf = (access: ClientAccess, groups: GroupsSettings): AccessGroup[] => [
	...toAccessGroups(access.groups, GroupSource.GX_GROUPS, groups),
	...toAccessGroups(access.ssoGroups, GroupSource.SSO_GROUPS, groups),
];

/** The groups of the access list: drafts first, then the saved ones. */
export const groupAccessRows = (drafts: GroupDraft[], accessGroups: AccessGroup[]): AccessGroup[] => [
	...drafts.map((draft) => ({ ...draft, isArchived: false })),
	...accessGroups,
];

/** The groups a query finds by part of the id or name, in any case. */
export const searchGroups = <T extends { id: string; name: string }>(query: string, groups: T[]): T[] => {
	const search = query.trim().toLowerCase();
	if (!search) return [];
	return groups.filter(
		(group) => group.id.toLowerCase().includes(search) || group.name.toLowerCase().includes(search),
	);
};

/** The external readers of the access list a query finds, by email. */
export const searchAccessGuests = <T extends { value: string }>(query: string, guests: T[]): T[] => {
	const search = normalizeEmail(query);
	if (!search) return [];
	return guests.filter((guest) => normalizeEmail(guest.value).includes(search));
};

/** The groups the old access window offered: the workspace's groups and those other configurable catalogs name, archived left out. */
export const localGroupCandidates = (groups: GroupsSettings, resources: ResourcesSettings[]): GroupCandidate[] => {
	const candidates = new Map<string, GroupCandidate>();
	const add = (id: string, source: GroupSource, name: string) => {
		const candidate = { id, source, name };
		if (isArchivedGroup(id, source, groups) || candidates.has(groupKey(candidate))) return;
		candidates.set(groupKey(candidate), candidate);
	};
	for (const [id, group] of Object.entries(groups)) add(id, GroupSource.GX_GROUPS, group.name || id);
	for (const { access } of resources) {
		for (const group of access.groups ?? []) add(group.id, GroupSource.GX_GROUPS, groupName(group.id, groups));
		for (const group of access.ssoGroups ?? []) add(group.id, GroupSource.SSO_GROUPS, group.name || group.id);
	}
	return [...candidates.values()];
};

export const searchGroupCandidates = ({
	query,
	candidates,
	ssoGroups,
	taken,
}: {
	query: string;
	candidates: GroupCandidate[];
	ssoGroups: searchGroupInfo[];
	taken: Array<{ id: string; source: GroupSource }>;
}): GroupCandidate[] => {
	if (!query.trim()) return [];
	const takenKeys = new Set(taken.map(groupKey));
	const local = searchGroups(query, candidates).filter((group) => !takenKeys.has(groupKey(group)));
	const shown = new Set([...takenKeys, ...local.map(groupKey)]);
	const sso = ssoGroups
		.map((group) => ({ id: group.id, name: group.name || group.id, source: GroupSource.SSO_GROUPS }))
		.filter((group) => !shown.has(groupKey(group)));
	return [...local, ...sso];
};

/** The group a typed query names exactly, by id or name. */
export const exactGroup = (query: string, groups: GroupCandidate[]) => {
	const search = query.trim().toLowerCase();
	return groups.find((group) => group.id.toLowerCase() === search || group.name.toLowerCase() === search);
};

export const knownGuests = (resources: ResourcesSettings[]): string[] => {
	const guests = new Map<string, string>();
	for (const { access } of resources)
		for (const guest of access.externalUsers ?? [])
			if (!guests.has(normalizeEmail(guest.value))) guests.set(normalizeEmail(guest.value), guest.value);
	return [...guests.values()];
};

export const searchGuests = ({ query, guests, taken }: { query: string; guests: string[]; taken: string[] }) => {
	const search = normalizeEmail(query);
	if (!search) return [];
	const takenEmails = new Set(taken.map(normalizeEmail));
	return guests.filter((guest) => !takenEmails.has(normalizeEmail(guest)) && normalizeEmail(guest).includes(search));
};

export const isGuestDomainAllowed = (
	email: string,
	guestsSettings?: Pick<GuestsSettings, "whitelistEnabled" | "domains"> | null,
): boolean => {
	if (!guestsSettings?.whitelistEnabled) return true;
	const domain = email.trim().split("@")[1]?.toLowerCase();
	return Boolean(domain && (guestsSettings.domains ?? []).some((d) => d.trim().toLowerCase() === domain));
};

export const newGuestEmail = ({ query, guests, taken }: { query: string; guests: string[]; taken: string[] }) => {
	const email = query.trim();
	if (!validateEmail(email)) return null;
	const known = new Set([...guests, ...taken].map(normalizeEmail));
	return known.has(normalizeEmail(email)) ? null : email;
};
