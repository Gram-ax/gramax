import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useOpenState } from "@ext/enterprise/components/admin/hooks/useOpenState";
import type { RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import { buildBulkGroupChanges } from "@ext/enterprise/components/admin/settings/groups/model/buildBulkGroupChanges";
import { nameColumn } from "@ext/enterprise/components/admin/settings/members/config/nameColumn";
import { userColumn, userColumnId } from "@ext/enterprise/components/admin/settings/members/config/userColumn";
import {
	type AccessRow,
	type BulkAccessRow,
	useBulkAccessDraft,
} from "@ext/enterprise/components/admin/settings/members/hooks/useBulkAccessDraft";
import {
	type BulkLinkedRow,
	useBulkLinkedDraft,
} from "@ext/enterprise/components/admin/settings/members/hooks/useBulkLinkedDraft";
import type { AccessChange } from "@ext/enterprise/components/admin/settings/members/model/AccessChange";
import {
	findGroupMember,
	type GesRepo,
	type GroupMember,
	getBulkRepoRowId,
	getBulkUserRowId,
	getGroupRowId,
	getRepoRowId,
	getUserRowId,
	isSystemGroup,
	type MemberAccess,
	type MemberAggregate,
	type UserMember,
} from "@ext/enterprise/components/admin/settings/members/model/Member";
import {
	getGroupRules,
	isMixedRole,
	MIXED_ROLE,
	type RoleValue,
	useGroupRoleRules,
} from "@ext/enterprise/components/admin/settings/members/model/roleRules";
import {
	isSsoGroupRoleRestricted,
	resolveSsoGroupRole,
} from "@ext/enterprise/components/admin/settings/members/model/ssoGroupRoleRestrictions";
import { useResourceCatalogs } from "@ext/enterprise/components/admin/settings/resources/hooks/useResourceCatalogs";
import { repoColumn, repoColumnId } from "@ext/enterprise/components/admin/settings/resources/model/repoColumn";
import { useRowSelectionWithData } from "@ext/enterprise/components/admin/ui-kit/table/useRowSelection";
import { useEditorSheet } from "@ext/enterpriseCommon/hooks/useEditorSheet";
import type { ColumnDef } from "@ui-kit/DataTable";
import { useCallback, useEffect, useMemo, useState } from "react";

interface UseBulkGroupsCardArgs {
	groups: GroupMember[];
	aggregate: MemberAggregate;
	onApply: (changes: AccessChange[]) => Promise<void>;
	onClose: () => void;
}

const resolveContainerGroupRole = (group: GroupMember, role: RoleId): RoleId => {
	return resolveSsoGroupRole(group.source, role);
};

const resolveBulkGroupRole = (containers: Map<string, AccessRow<GroupMember>>): RoleValue => {
	const editableRoles = [...containers.values()]
		.filter((entry) => !isSsoGroupRoleRestricted(entry.cont.source))
		.map((entry) => entry.role);
	if (!editableRoles.length) return "reader";
	return editableRoles.every((role) => role === editableRoles[0]) ? editableRoles[0] : MIXED_ROLE;
};

const getBulkGroupRules = (row: BulkAccessRow<GesRepo, GroupMember>) => {
	const containers = [...row.containers.values()];
	const source =
		containers.find((entry) => !isSsoGroupRoleRestricted(entry.cont.source))?.cont.source ??
		containers[0]?.cont.source;
	return getGroupRules(source);
};

export const useBulkGroupsCard = (args: UseBulkGroupsCardArgs) => {
	const catalogs = useResourceCatalogs();
	const { groups, aggregate, onApply, onClose } = args;

	const { ssoUsersEnabled } = useSettings();

	const accessPickerState = useOpenState({ keyBase: "access" });
	const userPickerState = useOpenState({ keyBase: "user" });

	const hasSystemOrSso = useMemo(() => groups.some(isSystemGroup), [groups]);

	const roleRulesSource =
		groups.find((group) => !isSsoGroupRoleRestricted(group.source))?.source ?? groups[0]?.source;
	const { roleRules } = useGroupRoleRules(roleRulesSource);

	const accessInitial = useMemo(() => {
		const res = new Map<string, BulkAccessRow<GesRepo, GroupMember>>();
		for (const g of groups) {
			const accesses = aggregate.groupAccesses.get(g.id);
			if (!accesses) continue;
			for (const a of accesses) {
				const repo = aggregate.repoById.get(a.resourceId);
				if (!repo) continue;
				const role = resolveContainerGroupRole(g, a.role);
				let ex = res.get(a.resourceId);
				if (!ex) {
					ex = {
						ent: repo,
						role,
						containers: new Map(),
					};
					res.set(a.resourceId, ex);
				}

				ex.containers.set(g.id, {
					cont: g,
					role,
				});
			}
		}
		for (const row of res.values()) row.role = resolveBulkGroupRole(row.containers);
		return res;
	}, [aggregate.groupAccesses, aggregate.repoById, groups]);

	const getGroupNames = (xs: AccessRow<GroupMember>[]) => {
		return xs.map((x) => x.cont.name);
	};

	const {
		rows: accessRows,
		columns: baseColumns,
		remove: removeRepos,
		add: addAccesses,
		applyToAll: addAccessesToAll,
		rowVersions,
		validate,
	} = useBulkAccessDraft({
		initial: accessInitial,
		allContainers: groups,
		roleRules,
		getRoleRules: getBulkGroupRules,
		getEntId: getRepoRowId,
		getContId: getGroupRowId,
		getNames: getGroupNames,
		resolveContainerRole: resolveContainerGroupRole,
		resolveRowRole: resolveBulkGroupRole,
	});

	const accessColumns = useMemo(
		() => [
			repoColumn<BulkAccessRow<GesRepo, GroupMember>>({
				catalogs,
				getValue: (row) => row.ent.id,
			}),
			...baseColumns,
		],
		[catalogs, baseColumns],
	);

	const {
		rowSelection: accessSelection,
		setRowSelection: setAccessSelection,
		selectedRows: selectedAccesses,
	} = useRowSelectionWithData(accessRows, getBulkRepoRowId);

	const accessPreselected = useMemo(() => new Set(accessRows.map((r) => r.ent.id)), [accessRows]);

	const removeSelectedAccesses = useCallback(() => {
		removeRepos(selectedAccesses.map((x) => x.ent.id));
	}, [selectedAccesses, removeRepos]);

	const addSelectedAccessesToAll = useCallback(() => {
		addAccessesToAll(selectedAccesses);
	}, [selectedAccesses, addAccessesToAll]);

	const isAccessApplyToAllDisabled = useMemo(
		() =>
			selectedAccesses.some((row) => {
				const role = isMixedRole(row.role) ? "reader" : row.role;
				return Boolean(roleRules.disabledReason(role));
			}),
		[selectedAccesses, roleRules],
	);

	const addPickedAccesses = useCallback(
		(adding: MemberAccess[]) => {
			addAccesses(
				adding.map((x) => ({
					ent: {
						id: x.resourceId,
						isBase: false,
						groupAccess: [],
						guestAccess: [],
						userAccess: [],
					},
					role: x.role,
					branches: x.branches,
				})),
			);
		},
		[addAccesses],
	);

	const [linkedMap, setLinkedMap] = useState(new Map<string, BulkLinkedRow<UserMember, GroupMember>>());

	useEffect(() => {
		setLinkedMap((prev) => {
			const next = new Map(prev);
			for (const g of groups) {
				const users = aggregate.groupToUsers.get(g.id);
				if (!users) continue;
				for (const a of users) {
					const user = findGroupMember(aggregate, a);
					if (!user) continue;
					let ex = next.get(a);
					if (!ex) {
						ex = {
							ent: user,
							containers: new Map(),
						};
						next.set(a, ex);
					} else {
						ex.ent = user;
					}

					ex.containers.set(g.id, {
						cont: g,
					});
				}
			}
			return next;
		});
	}, [aggregate, groups]);

	const {
		rows: userRows,
		columns: userBaseColumns,
		remove: removeUsers,
		add: addUsers,
		applyToAll: addUsersToAll,
	} = useBulkLinkedDraft({
		rowsMap: linkedMap,
		setRowsMap: setLinkedMap,
		allContainers: groups,
		getContId: getGroupRowId,
		getEntId: getUserRowId,
	});

	const userColumns = useMemo<ColumnDef<BulkLinkedRow<UserMember, GroupMember>>[]>(
		() => [
			userColumn({
				getName: (row) => row.ent.value,
			}),
			...(ssoUsersEnabled
				? [
						nameColumn<BulkLinkedRow<UserMember, GroupMember>>({
							getName: (row) => row.ent.name,
						}),
					]
				: []),
			...userBaseColumns,
		],
		[userBaseColumns, ssoUsersEnabled],
	);

	const {
		rowSelection: userSelection,
		setRowSelection: setUserSelection,
		selectedRows: selectedUsers,
	} = useRowSelectionWithData(userRows, getBulkUserRowId);

	const userPreselected = useMemo(() => new Set(userRows.map((r) => r.ent.value)), [userRows]);

	const removeSelectedUsers = useCallback(() => {
		removeUsers(selectedUsers.map((x) => x.ent.value));
	}, [selectedUsers, removeUsers]);

	const addSelectedUsersToAll = useCallback(() => {
		addUsersToAll(selectedUsers);
	}, [selectedUsers, addUsersToAll]);

	const addPickedUsers = useCallback(
		(picked: UserMember[]) => {
			addUsers(picked.map((x) => ({ ent: x })));
		},
		[addUsers],
	);

	const buildChanges = useCallback(
		() =>
			buildBulkGroupChanges({
				groups,
				draftAccess: accessRows,
				draftUser: userRows,
				origAccess: aggregate.groupAccesses,
				origUser: aggregate.groupToUsers,
			}),
		[groups, aggregate.groupAccesses, aggregate.groupToUsers, accessRows, userRows],
	);

	const { saving, saveError, showUnsaved, setShowUnsaved, requestClose, persist, submit, close } = useEditorSheet({
		buildChanges,
		apply: onApply,
		onClose,
		validate,
	});

	return {
		access: {
			rows: accessRows,
			rowVersions,
			getId: getBulkRepoRowId,
			columns: accessColumns,
			preselected: accessPreselected,
			selection: accessSelection,
			setSelection: setAccessSelection,
			selected: selectedAccesses,
			removeSelected: removeSelectedAccesses,
			addSelectedToAll: addSelectedAccessesToAll,
			isApplyToAllDisabled: isAccessApplyToAllDisabled,
			searchColumnId: repoColumnId,
			picker: {
				...accessPickerState,
				picked: addPickedAccesses,
			},
		},
		user: {
			show: !hasSystemOrSso,
			rows: userRows,
			getId: getBulkUserRowId,
			columns: userColumns,
			preselected: userPreselected,
			selection: userSelection,
			setSelection: setUserSelection,
			selected: selectedUsers,
			removeSelected: removeSelectedUsers,
			addSelectedToAll: addSelectedUsersToAll,
			searchColumnId: userColumnId,
			picker: {
				...userPickerState,
				picked: addPickedUsers,
			},
			ssoEnabled: ssoUsersEnabled,
		},
		form: {
			saving,
			saveError,
			showUnsaved,
			setShowUnsaved,
			persist,
			submit,
			close,
			requestClose,
		},
		aggregate,
		roleRules,
	};
};
