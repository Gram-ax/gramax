import { useGroupList } from "@ext/enterprise/components/admin/settings/groups/hooks/useGroupList";
import { groupBadgesColumn } from "@ext/enterprise/components/admin/settings/members/config/groupBadgesColumn";
import { groupColumn } from "@ext/enterprise/components/admin/settings/members/config/groupColumn";
import {
	type GroupMember,
	getGroupRowId,
	type MemberAggregate,
} from "@ext/enterprise/components/admin/settings/members/model/Member";
import { TypeFilterDropdown } from "@ext/enterprise/components/admin/settings/users/components/TypeFilterDropdown";
import { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import type { ColumnDef } from "@ui-kit/DataTable";
import { type Dispatch, type SetStateAction, useCallback, useMemo } from "react";

export interface UseGroupPickerDialogContentArgs {
	aggregate: MemberAggregate;
	preselected: Set<string>;
	setRowsMap: Dispatch<SetStateAction<Map<string, GroupMember>>>;
}

export const useGroupPickerDialogContent = (args: UseGroupPickerDialogContentArgs) => {
	const { aggregate, preselected, setRowsMap } = args;

	const onGroupsLoad = useCallback(
		(xs: GroupMember[]) => {
			setRowsMap((prev) => {
				const next = new Map(prev);
				xs.map((x) => next.set(x.id, x));
				return next;
			});
		},
		[setRowsMap],
	);

	const groupList = useGroupList({ aggregate, onGroupsLoad, enabled: true });
	// The catalog access list can reference a group that is missing from the group configuration.
	const rows = useMemo(
		() =>
			groupList.data.groups.filter(
				(group) =>
					group.source === GroupSource.GX_GROUPS &&
					!group.isSystem &&
					aggregate.groupToUsers.has(group.id) &&
					!preselected.has(group.id),
			),
		[groupList.data.groups, aggregate.groupToUsers, preselected],
	);

	const columns = useMemo<ColumnDef<GroupMember>[]>(
		() => [
			groupColumn({
				getId: (row) => row.id,
				getLabel: (row) => row.name,
			}),
			groupBadgesColumn({
				getId: (row) => row.id,
				getSource: (row) => row.source,
				isWorkspaceOwner: (row) => row.isWorkspaceOwner,
			}),
		],
		[],
	);

	const headerLeftControls = (
		<TypeFilterDropdown<"owner">
			onSelectType={groupList.filter.type.set}
			selectedType={groupList.filter.type.selected === "owner" ? "owner" : null}
			types={["owner"]}
		/>
	);

	return {
		data: {
			rows: rows,
			columns,
			isLoading: groupList.data.isLoading,
			getRowId: getGroupRowId,
			filter: groupList.filter,
		},
		headerLeftControls,
	};
};
