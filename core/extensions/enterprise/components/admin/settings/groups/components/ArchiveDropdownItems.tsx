import t from "@ext/localization/locale/translate";
import { ConfirmMenuItem } from "@ui-kit/ConfirmPopover";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon/Icon";

type ArchiveDropdownItemProps = {
	selectedCount: number;
	onConfirm: () => void;
	disabled?: boolean;
};

export const ArchiveDropdownItem = ({ selectedCount, onConfirm, disabled }: ArchiveDropdownItemProps) => (
	<ConfirmMenuItem
		confirm={{
			title:
				selectedCount === 1
					? t("enterprise.admin.groups.archive.confirm-title")
					: t("enterprise.admin.groups.archive.confirm-title-many"),
			description:
				selectedCount === 1
					? t("enterprise.admin.groups.archive.confirm-body")
					: t("enterprise.admin.groups.archive.confirm-body-many").replace(
							"{{count}}",
							String(selectedCount),
						),
			confirmText: t("enterprise.admin.groups.archive.action"),
			icon: "info",
			status: "warning",
		}}
		disabled={disabled}
		onConfirm={onConfirm}
	>
		<Icon icon="archive" />
		{t("enterprise.admin.groups.archive.action")}
	</ConfirmMenuItem>
);

export const RestoreDropdownItem = ({ onSelect }: { onSelect: () => void }) => (
	<DropdownMenuItem onSelect={onSelect}>
		<Icon icon="archive-restore" />
		{t("enterprise.admin.groups.archive.restore")}
	</DropdownMenuItem>
);
