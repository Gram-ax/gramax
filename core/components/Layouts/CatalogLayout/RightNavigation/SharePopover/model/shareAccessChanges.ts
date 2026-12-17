import type { RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import type { AccessChange } from "@ext/enterprise/components/admin/settings/members/model/AccessChange";
import { applyAccessChanges } from "@ext/enterprise/components/admin/settings/members/model/applyAccessChanges";
import { emailKey } from "@ext/enterprise/components/admin/settings/members/model/Member";
import type {
	ClientAccess,
	ClientAccessUser,
} from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import type { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";

const resourceId = "catalog";

/** The catalog's access after the changes, edited by the admin settings' access model. */
export const applyCatalogAccessChanges = (access: ClientAccess, changes: AccessChange[]): ClientAccess => {
	const current = { ...access, ssoGroups: access.ssoGroups ?? [], externalUsers: access.externalUsers ?? [] };
	const [resource] = applyAccessChanges(
		{ resources: [{ id: resourceId, mainBranch: "", mainBranchProtected: false, access: current }], groups: {} },
		changes,
	).resources;
	// GES sends an SSO group with its name; the model writes the entry without one.
	const ssoNames = new Map(current.ssoGroups.map((group) => [group.id, group.name]));
	return {
		...resource.access,
		ssoGroups: resource.access.ssoGroups.map((group) =>
			!group.name && ssoNames.get(group.id) ? { ...group, name: ssoNames.get(group.id) } : group,
		),
	};
};

export const memberRoleChange = (access: ClientAccess, email: string, role: RoleId | "remove"): AccessChange => {
	const isGuest = (access.externalUsers ?? []).some((guest) => emailKey(guest.value) === emailKey(email));
	if (isGuest)
		return role === "remove"
			? { kind: "removeGuestAccess", userId: email, resourceId }
			: { kind: "setGuestAccess", userId: email, resourceId };
	return role === "remove"
		? { kind: "removeUserAccess", userId: email, resourceId }
		: { kind: "setUserAccess", userId: email, resourceId, role };
};

export const groupRoleChange = (group: { id: string; source: GroupSource }, role: RoleId | "remove"): AccessChange =>
	role === "remove"
		? { kind: "removeGroupAccess", groupId: group.id, source: group.source, resourceId }
		: { kind: "setGroupAccess", groupId: group.id, source: group.source, resourceId, role };

export const draftAccessChanges = ({
	users,
	groups,
	guests,
}: {
	users: ClientAccessUser[];
	groups: Array<{ id: string; source: GroupSource; role: RoleId }>;
	guests: ClientAccessUser[];
}): AccessChange[] => [
	...users.map(({ value, role }): AccessChange => ({ kind: "setUserAccess", userId: value, resourceId, role })),
	...groups.map((group) => groupRoleChange(group, group.role)),
	...guests.map(({ value }): AccessChange => ({ kind: "setGuestAccess", userId: value, resourceId })),
];
