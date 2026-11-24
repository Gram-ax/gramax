import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAccessPage } from "@ext/enterprise/components/admin/hooks/useAccessPage";
import { useSheetSlot } from "@ext/enterprise/components/admin/hooks/useSheetSlot";
import { nameColumn } from "@ext/enterprise/components/admin/settings/members/config/nameColumn";
import { userBadgesColumn } from "@ext/enterprise/components/admin/settings/members/config/userBadgesColumn";
import { userColumn } from "@ext/enterprise/components/admin/settings/members/config/userColumn";
import { useAccessSnapshot } from "@ext/enterprise/components/admin/settings/members/hooks/useAccessSnapshot";
import type { AccessChange } from "@ext/enterprise/components/admin/settings/members/model/AccessChange";
import {
	emailKey,
	getUserRowId,
	type UserMember,
} from "@ext/enterprise/components/admin/settings/members/model/Member";
import { useUserList } from "@ext/enterprise/components/admin/settings/users/hooks/useUserList";
import { useRowSelection } from "@ext/enterprise/components/admin/ui-kit/table/useRowSelection";
import t from "@ext/localization/locale/translate";
import type { ColumnDef } from "@ui-kit/DataTable";
import { useCallback, useMemo, useState } from "react";

export const useUsersViewModel = () => {
	const { ssoUsersEnabled, settings } = useSettings();
	const guestsEnabled = settings?.workspace?.modules?.guests ?? false;
	const { isLoading, retry, tabError } = useAccessPage();

	const { aggregate, isLoading: isSnapshotLoading, applyAndSave } = useAccessSnapshot({ enabled: !isLoading });

	const [isDeleting, setIsDeleteing] = useState(false);
	const { rowSelection, selectedIds, setRowSelection } = useRowSelection();

	const singleSlot = useSheetSlot<UserMember | null>({ keyBase: "single" });
	const bulkSlot = useSheetSlot<UserMember[]>({ keyBase: "bulk" });

	const [rowsMap, setRowsMap] = useState<Map<string, UserMember>>(new Map());

	const onUsersLoad = useCallback((users: UserMember[]) => {
		setRowsMap((prev) => {
			const next = new Map(prev);
			users.forEach((x) => next.set(x.value, x));
			return next;
		});
	}, []);

	const userList = useUserList({
		aggregate,
		onUsersLoad,
		enabled: !isSnapshotLoading,
		guestsEnabled,
	});

	const userColumns = useMemo<ColumnDef<UserMember>[]>(
		() => [
			userColumn({
				header: t("email"),
				getName: (row) => row.value,
				isEditor: (row) => row.isEditor,
				isWorkspaceOwner: (row) => row.isWorkspaceOwner,
			}),
			...(ssoUsersEnabled
				? [
						nameColumn<UserMember>({
							getName: (row) => row.name,
						}),
					]
				: []),
			userBadgesColumn({
				isEditor: (row) => row.isEditor,
				isGuest: (row) => row.isGuest,
				isWorkspaceOwner: (row) => row.isWorkspaceOwner,
			}),
		],
		[ssoUsersEnabled],
	);

	const openBulkSelected = useCallback(() => {
		const users = selectedIds.map((x) => rowsMap.get(x)).filter((user) => user && !user.isGuest);
		if (users.length) bulkSlot.openWith(users);
	}, [selectedIds, rowsMap, bulkSlot.openWith]);

	const removeSelected = useCallback(async () => {
		await applyAndSave(
			selectedIds.flatMap((x): AccessChange[] => {
				if (rowsMap.get(x)?.isGuest) return [{ kind: "removeGuestEverywhere", userId: x }];
				// An external reader in a group is listed as a user, so its external access goes too
				const change: AccessChange = { kind: "removeUserEverywhere", userId: x };
				if (!aggregate.guestsByValue.has(emailKey(x))) return [change];
				return [change, { kind: "removeGuestEverywhere", userId: x }];
			}),
		);
		setRowSelection({});
	}, [selectedIds, rowsMap, aggregate.guestsByValue, applyAndSave, setRowSelection]);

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
			rows: userList.data.users,
			getId: getUserRowId,
			columns: userColumns,
			filterTypes: guestsEnabled ? (["editor", "owner", "guest"] as const) : (["editor", "owner"] as const),
			selection: rowSelection,
			setSelection: setRowSelection,
			selected: selectedIds,
			isLoading: userList.data.isLoading || isSnapshotLoading,
			filter: userList.filter,
			delete: {
				isDeleting,
				confirm: confirmDelete,
			},
			ssoEnabled: ssoUsersEnabled,
		},
		card: {
			bulk: {
				...bulkSlot,
				openSelected: openBulkSelected,
			},
			single: singleSlot,
		},
		form: {
			isLoading: isLoading || isSnapshotLoading,
			tabError,
			retry,
		},
		aggregate,
		applyChanges: applyAndSave,
		occupiedEditors: aggregate.editors.length,
		totalEditors: aggregate.editorsCount,
	};
};
