import type { GroupValue } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import type { EditorsSettings } from "@ext/enterprise/components/admin/settings/editors/types/EditorsComponentTypes";
import type { ResourcesSettings } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import type { WorkspaceSettings } from "@ext/enterprise/components/admin/settings/workspace/types/WorkspaceComponent";

/** Everything one save of the access settings changes: GES applies it whole or not at all. */
export type AccessSave = {
	resources: { upserts: ResourcesSettings[]; deletes: string[] };
	groups: {
		upserts: { groupId: string; groupValue: GroupValue[]; groupName?: string; createOnly?: boolean }[];
		renames: { groupId: string; groupName: string }[];
		deletes: string[];
		archives: { groupId: string; archived: boolean }[];
	};
	workspace?: WorkspaceSettings;
	editors?: EditorsSettings;
	users: { deletes: string[] };
};

export const savesGroups = ({ groups }: AccessSave): boolean =>
	groups.upserts.length > 0 || groups.renames.length > 0 || groups.deletes.length > 0 || groups.archives.length > 0;

export const savesResources = ({ resources }: AccessSave): boolean =>
	resources.upserts.length > 0 || resources.deletes.length > 0;

export const savesUsers = ({ users }: AccessSave): boolean => users.deletes.length > 0;
