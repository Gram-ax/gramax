import { AlertDialogContent as UiKitAlertDialogContent } from "ics-ui-kit/components/alert-dialog";
import type { FC } from "react";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitAlertDialogContentProps = Omit<
	ExtractComponentGeneric<typeof UiKitAlertDialogContent>,
	"overlayType" | "overlayBlur"
>;

export const AlertDialogContent: FC<UiKitAlertDialogContentProps> = (props) => {
	return (
		<UiKitAlertDialogContent
			{...props}
			data-qa="modal-content"
			data-testid="modal"
			overlayBlur={false}
			overlayType="dimmed"
		/>
	);
};
