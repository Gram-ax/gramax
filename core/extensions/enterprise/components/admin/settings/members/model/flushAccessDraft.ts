import type { SettingsContextType } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import type { AccessChange } from "@ext/enterprise/components/admin/settings/members/model/AccessChange";
import {
	type AccessSave,
	savesGroups,
	savesResources,
	savesUsers,
} from "@ext/enterprise/components/admin/settings/members/model/AccessSave";
import {
	type AccessSnapshot,
	applyAccessChanges,
} from "@ext/enterprise/components/admin/settings/members/model/applyAccessChanges";
import type { ResourcesSettings } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import { deepEqual } from "@ext/enterprise/utils/deepEqual";

export type AccessDraftMutators = Pick<SettingsContextType, "saveAccess" | "ensureLoaded">;

export const flushAccessDraft = async (base: AccessSnapshot, draft: AccessSnapshot, m: AccessDraftMutators) => {
	const save = diffAccess(base, draft);
	const groupsChanged = savesGroups(save);
	const resourcesChanged = savesResources(save);
	if (!groupsChanged && !resourcesChanged && !save.workspace && !save.editors && !savesUsers(save)) return;

	await m.saveAccess(save);
	if (groupsChanged) await m.ensureLoaded("groups", true);
	if (resourcesChanged) await m.ensureLoaded("resources", true);
};

const diffAccess = (base: AccessSnapshot, draft: AccessSnapshot): AccessSave => {
	const groups: AccessSave["groups"] = { upserts: [], renames: [], deletes: [], archives: [] };
	for (const [groupId, data] of Object.entries(draft.groups)) {
		const previous = Object.hasOwn(base.groups, groupId) ? base.groups[groupId] : undefined;
		if (!previous || !deepEqual(previous.members, data.members)) {
			groups.upserts.push({
				groupId,
				groupValue: data.members ?? [],
				groupName: data.name,
				...(!previous && { createOnly: true }),
			});
		} else if (previous.name !== data.name) {
			groups.renames.push({ groupId, groupName: data.name });
		}
		if (!!previous?.archived !== !!data.archived) groups.archives.push({ groupId, archived: !!data.archived });
	}
	groups.deletes = Object.keys(base.groups).filter((id) => !Object.hasOwn(draft.groups, id));

	return {
		resources: diffResources(base.resources, draft.resources),
		groups,
		workspace: draft.workspace && !deepEqual(base.workspace, draft.workspace) ? draft.workspace : undefined,
		editors: draft.editors && !deepEqual(base.editors, draft.editors) ? draft.editors : undefined,
		users: { deletes: draft.removedUsers ?? [] },
	};
};

export const collectChangedResources = (base: AccessSnapshot, changes: AccessChange[]): ResourcesSettings[] =>
	diffResources(base.resources, applyAccessChanges(base, changes).resources).upserts;

const diffResources = (base: ResourcesSettings[], next: ResourcesSettings[]) => {
	const baseMap = new Map(base.map((x) => [x.id, x]));
	const nextMap = new Map(next.map((x) => [x.id, x]));
	const upserts = next.filter((x) => !deepEqual(baseMap.get(x.id), x));
	const deletes = base.filter((x) => !nextMap.has(x.id)).map((b) => b.id);
	return { upserts, deletes };
};
