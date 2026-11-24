import type { UseUserAccessPickerDialogContentArgs } from "@ext/enterpriseCommon/hooks/useUserAccessPickerDialogContent";
import type { RowSelectionState } from "@ui-kit/DataTable";
import type { Dispatch, SetStateAction } from "react";

export type UserAccessPickerDialogContentProps = Omit<UseUserAccessPickerDialogContentArgs, "extraUsers"> & {
	selectedIds: string[];
	selection: RowSelectionState;
	setSelection: Dispatch<SetStateAction<RowSelectionState>>;
};
