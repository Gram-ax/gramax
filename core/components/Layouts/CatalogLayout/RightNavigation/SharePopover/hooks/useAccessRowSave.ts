import { usePendingShareNotification } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/usePendingShareNotification";
import { applyCatalogAccessChanges } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessChanges";
import { showAccessSaveError } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessErrors";
import type { SaveAccess } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessSave";
import type { RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import type { AccessChange } from "@ext/enterprise/components/admin/settings/members/model/AccessChange";
import type { ClientAccess } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import { useRef, useState } from "react";

/** The row whose role is being saved: a person's email or a group's name, as the row shows it. */
export type SavingRow = { value: string; role: RoleId | "remove" };

export type SaveRow = (row: SavingRow, changes: AccessChange[], promoteToEditors?: string[]) => Promise<void>;

/** Whether a row's role can be changed right now, the same for every row of the list. */
export type AccessRowEditing = {
	canEditAccess: boolean;
	isOffline: boolean;
	isSaving: boolean;
	savingRow: SavingRow | null;
};

/** Saves a change of one row's role at once; one instance serves every section, so one row saves at a time. */
export const useAccessRowSave = ({
	access,
	canEditAccess,
	isSaving,
	notifyRoleChanges,
	onAccessChange,
}: {
	access: ClientAccess | null;
	canEditAccess: boolean;
	isSaving: boolean;
	notifyRoleChanges: boolean;
	onAccessChange: SaveAccess;
}) => {
	const [savingRow, setSavingRow] = useState<SavingRow | null>(null);
	// The state is stale until the next render, and a second quick change must not save over the first.
	const isRowSaving = useRef(false);
	const pendingNotification = usePendingShareNotification();

	const saveRow: SaveRow = async (row, changes, promoteToEditors) => {
		if (!access || !canEditAccess || isSaving || isRowSaving.current) return;
		isRowSaving.current = true;
		setSavingRow(row);
		try {
			const next = applyCatalogAccessChanges(access, changes);
			if (notifyRoleChanges) {
				await onAccessChange(
					next,
					promoteToEditors,
					undefined,
					pendingNotification.next(JSON.stringify(changes)),
				);
			} else await onAccessChange(next, promoteToEditors);
			pendingNotification.clear();
		} catch (error) {
			pendingNotification.onError(error);
			showAccessSaveError(error);
		} finally {
			isRowSaving.current = false;
			setSavingRow(null);
		}
	};

	return { savingRow, saveRow };
};
