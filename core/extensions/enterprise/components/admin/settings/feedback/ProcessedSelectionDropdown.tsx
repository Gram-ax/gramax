import {
	BulkDeleteDropdownItem,
	SelectionDropdown,
} from "@ext/enterprise/components/admin/ui-kit/table/SelectionDropdown";
import t from "@ext/localization/locale/translate";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";

interface ProcessedSelectionDropdownProps {
	selectedCount: number;
	isMarking: boolean;
	onMark: (processed: boolean) => void;
	/** Deletes the selected rows; a report without it deletes nothing. */
	onDelete?: () => void;
}

/** The actions on the selected rows, the way the users and the groups archive theirs. */
export const ProcessedSelectionDropdown = ({
	selectedCount,
	isMarking,
	onMark,
	onDelete,
}: ProcessedSelectionDropdownProps) => (
	<SelectionDropdown isLoading={isMarking} selectedCount={selectedCount}>
		<DropdownMenuItem onSelect={() => onMark(true)}>
			<Icon icon="check" />
			{t("enterprise.admin.feedback.report.mark-processed")}
		</DropdownMenuItem>
		<DropdownMenuItem onSelect={() => onMark(false)}>
			<Icon icon="x" />
			{t("enterprise.admin.feedback.report.mark-unprocessed")}
		</DropdownMenuItem>
		{onDelete && <BulkDeleteDropdownItem onConfirm={onDelete} selectedCount={selectedCount} />}
	</SelectionDropdown>
);
