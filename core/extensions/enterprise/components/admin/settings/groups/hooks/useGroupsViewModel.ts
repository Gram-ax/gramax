import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAccessPage } from "@ext/enterprise/components/admin/hooks/useAccessPage";
import { useSheetSlot } from "@ext/enterprise/components/admin/hooks/useSheetSlot";
import { restoreColumn } from "@ext/enterprise/components/admin/settings/groups/config/restoreColumn";
import { useGroupList } from "@ext/enterprise/components/admin/settings/groups/hooks/useGroupList";
import { groupBadgesColumn } from "@ext/enterprise/components/admin/settings/members/config/groupBadgesColumn";
import { groupColumn } from "@ext/enterprise/components/admin/settings/members/config/groupColumn";
import { useAccessSnapshot } from "@ext/enterprise/components/admin/settings/members/hooks/useAccessSnapshot";
import { type GroupMember, getGroupRowId } from "@ext/enterprise/components/admin/settings/members/model/Member";
import { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import { useRowSelection } from "@ext/enterprise/components/admin/ui-kit/table/useRowSelection";
import { toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { getSaveErrorText } from "@ext/enterprise/errors/getGesErrorText";
import t from "@ext/localization/locale/translate";
import type { ColumnDef } from "@ui-kit/DataTable";
import { toast } from "@ui-kit/Toast";
import { useCallback, useMemo, useState } from "react";

export const useGroupsViewModel = () => {
	const { ssoGroupsEnabled, gesUrl } = useSettings();
	const { isLoading, retry, tabError } = useAccessPage();

	const { aggregate, isLoading: isSnapshotLoading, applyAndSave } = useAccessSnapshot({ enabled: !isLoading });

	const [isDeleting, setIsDeleteing] = useState(false);
	const [isArchiving, setIsArchiving] = useState(false);
	const { rowSelection, setRowSelection, selectedIds } = useRowSelection();

	const singleSlot = useSheetSlot<GroupMember | null>({ keyBase: "single" });
	const bulkSlot = useSheetSlot<GroupMember[]>({ keyBase: "bulk" });

	const [rowsMap, setRowsMap] = useState<Map<string, GroupMember>>(new Map());

	const onGroupsLoad = useCallback((groups: GroupMember[]) => {
		setRowsMap((prev) => {
			const next = new Map(prev);
			groups.forEach((x) => next.set(x.id, x));
			return next;
		});
	}, []);

	const groupList = useGroupList({ aggregate, onGroupsLoad, enabled: !isSnapshotLoading });
	const showsArchived = groupList.filter.type.selected === "archived";

	const setArchived = useCallback(
		async (groupIds: string[], archived: boolean) => {
			setIsArchiving(true);
			try {
				await applyAndSave(groupIds.map((groupId) => ({ kind: "setGroupArchived", groupId, archived })));
				setRowSelection({});
			} catch (e) {
				toast(getSaveErrorText(toGesErrorCode(e), gesUrl));
			} finally {
				setIsArchiving(false);
			}
		},
		[applyAndSave, setRowSelection, gesUrl],
	);

	const groupsColumns = useMemo<ColumnDef<GroupMember>[]>(
		() => [
			groupColumn({
				getLabel: (row) => row.name,
				getId: (row) => row.id,
			}),
			groupBadgesColumn({
				getId: (row) => row.id,
				getSource: (row) => row.source,
				isWorkspaceOwner: (row) => row.isWorkspaceOwner,
				isArchived: (row) => !!row.isArchived,
			}),
			...(showsArchived ? [restoreColumn<GroupMember>((row) => void setArchived([row.id], false))] : []),
		],
		[showsArchived, setArchived],
	);

	// Rows picked under one filter are out of sight under another: keep the menu acting only on what is shown.
	const setTypeFilter = useCallback(
		(type: typeof groupList.filter.type.selected) => {
			setRowSelection({});
			groupList.filter.type.set(type);
		},
		[groupList.filter.type.set, setRowSelection],
	);

	const selectedGroups = useMemo(
		() => selectedIds.map((x) => rowsMap.get(x)).filter(Boolean),
		[selectedIds, rowsMap],
	);

	const openBulkSelected = useCallback(() => {
		bulkSlot.openWith(selectedGroups);
	}, [selectedGroups, bulkSlot.openWith]);

	const deleteDisabled = useMemo(
		() => selectedGroups.some((x) => x.isSystem || x.source === GroupSource.SSO_GROUPS),
		[selectedGroups],
	);

	const archiveDisabledReason = useMemo(() => {
		if (selectedGroups.some((x) => x.isSystem || x.source === GroupSource.SSO_GROUPS))
			return t("enterprise.admin.groups.archive.disabled-system");
		if (selectedGroups.some((x) => x.isWorkspaceOwner)) return t("enterprise.admin.groups.archive.disabled-owner");
	}, [selectedGroups]);

	const removeSelected = useCallback(async () => {
		await applyAndSave(selectedIds.map((groupId) => ({ kind: "removeGroupEverywhere", groupId })));
		setRowSelection({});
	}, [selectedIds, setRowSelection, applyAndSave]);

	const confirmDelete = useCallback(async () => {
		setIsDeleteing(true);
		try {
			await removeSelected();
		} finally {
			setIsDeleteing(false);
		}
	}, [removeSelected]);

	return {
		data: {
			rows: groupList.data.groups,
			getId: getGroupRowId,
			columns: groupsColumns,
			selection: rowSelection,
			setSelection: setRowSelection,
			selected: selectedIds,
			isLoading: groupList.data.isLoading || isSnapshotLoading,
			filter: {
				...groupList.filter,
				type: { selected: groupList.filter.type.selected, set: setTypeFilter },
			},
			showsArchived,
			delete: {
				disabled: deleteDisabled,
				isDeleting,
				confirm: confirmDelete,
			},
			archive: {
				disabledReason: archiveDisabledReason,
				isArchiving,
				archiveSelected: () => setArchived(selectedIds, true),
				restoreSelected: () => setArchived(selectedIds, false),
			},
			ssoEnabled: ssoGroupsEnabled,
		},
		card: {
			bulk: { ...bulkSlot, openSelected: openBulkSelected },
			single: singleSlot,
		},
		form: {
			isLoading,
			tabError,
			retry,
		},
		aggregate,
		applyChanges: applyAndSave,
	};
};
