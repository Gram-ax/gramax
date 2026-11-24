import t from "@ext/localization/locale/translate";
import { UnsavedChanges } from "@ui-kit/AlertDialog";
import { useCallback, useEffect, useState } from "react";

type UseSettingsCloseGuardParams = {
	isDirty: boolean;
	onDiscard: () => void;
	onClose?: () => void;
};

export const useSettingsCloseGuard = ({ isDirty, onDiscard, onClose }: UseSettingsCloseGuardParams) => {
	const [open, setOpen] = useState(true);
	const [pendingAction, setPendingAction] = useState<null | (() => void)>(null);

	useEffect(() => {
		if (!open) onClose?.();
	}, [open, onClose]);

	const queuePendingAction = useCallback((action: () => void) => {
		setPendingAction(() => action);
	}, []);

	const onDialogOpenChange = useCallback(
		(next: boolean) => {
			if (!next && isDirty) {
				queuePendingAction(() => setOpen(false));
				return;
			}
			setOpen(next);
		},
		[isDirty, queuePendingAction],
	);

	const close = useCallback(() => setOpen(false), []);

	const confirmationDialog = (
		<UnsavedChanges
			description={t("app-settings.exit-confirmation.body")}
			discardText={t("app-settings.exit-confirmation.exit")}
			keepEditingText={t("app-settings.exit-confirmation.keep-editing")}
			onDiscard={() => {
				onDiscard();
				pendingAction?.();
				setPendingAction(null);
			}}
			onOpenChange={(next) => {
				if (!next) setPendingAction(null);
			}}
			open={pendingAction !== null}
			title={t("app-settings.exit-confirmation.title")}
		/>
	);

	return { open, setOpen, close, onDialogOpenChange, queuePendingAction, confirmationDialog };
};
