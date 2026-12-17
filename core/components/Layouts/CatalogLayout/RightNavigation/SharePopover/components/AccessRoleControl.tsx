import type { AccessRowEditing } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useAccessRowSave";
import { getRoleName, type RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { OfflineRoleLabel, RoleLabel } from "./RoleLabel";
import { type GetRoleState, RoleSelect } from "./RoleSelect";

/** The role of one row of the access list: a picker, or a plain label where it cannot be changed. */
export const AccessRoleControl = ({
	editing,
	fixedLabel,
	getRoleState,
	onChange,
	role,
	showManagedHint,
	value,
}: {
	editing: AccessRowEditing;
	/** Shown instead of the role for a row nobody changes here: the current owner, an administrator. */
	fixedLabel?: string;
	getRoleState: GetRoleState;
	onChange: (role: RoleId | "remove") => void;
	role: RoleId;
	showManagedHint: boolean;
	/** The row's email or group name. */
	value: string;
}) => {
	const { canEditAccess, isOffline, isSaving, savingRow } = editing;
	if (fixedLabel) return <RoleLabel>{fixedLabel}</RoleLabel>;
	if (role === "reviewer" || !canEditAccess || isOffline)
		return <OfflineRoleLabel isOffline={isOffline}>{getRoleName(role)}</OfflineRoleLabel>;
	const isSavingRow = savingRow?.value === value;
	const displayedRole = isSavingRow && savingRow.role !== "remove" ? savingRow.role : role;
	return (
		<div className="flex min-w-0 max-w-full items-center">
			{isSavingRow && (
				<Icon
					aria-hidden="true"
					className="size-3 shrink-0 animate-spin motion-reduce:animate-none"
					data-testid="share-role-saving"
					icon="loader-circle"
				/>
			)}
			<RoleSelect
				ariaLabel={t("catalog.share.share-toggle.access.role-of", { email: value })}
				className={isSavingRow ? "cursor-not-allowed opacity-50" : undefined}
				disabled={isSaving || isSavingRow}
				getRoleState={getRoleState}
				onRemove={() => onChange("remove")}
				onRoleChange={onChange}
				role={displayedRole}
				showManagedHint={showManagedHint}
			/>
		</div>
	);
};
