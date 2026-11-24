import t from "@ext/localization/locale/translate";
import {
	AlertDialog,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogIcon,
	AlertDialogTitle,
} from "@ui-kit/AlertDialog";
import { Button } from "@ui-kit/Button";

export interface SendDiagnosticsConfirmProps {
	open?: boolean;
	onCancel: () => void;
	onDiscard: () => void;
	onSend: () => void;
}

/** Discard deletes the detailed recording only, never the logs. */
export const SendDiagnosticsConfirm = ({ onCancel, onDiscard, onSend, open = true }: SendDiagnosticsConfirmProps) => (
	<AlertDialog open={open}>
		<AlertDialogContent onEscapeKeyDown={onCancel}>
			<AlertDialogHeader className="grid grid-cols-[0_1fr] items-start gap-y-4 has-[>svg]:grid-cols-[1.5rem_1fr] has-[>svg]:gap-x-4">
				<AlertDialogIcon icon="upload" />
				<AlertDialogTitle className="col-start-2 mb-0 text-left">
					{t("app-settings.diagnostics.confirm.title")}
				</AlertDialogTitle>
				<AlertDialogDescription className="col-start-2 flex flex-col gap-2 text-left">
					<span>{t("app-settings.diagnostics.confirm.description")}</span>
					<span>{t("app-settings.diagnostics.confirm.retention")}</span>
				</AlertDialogDescription>
			</AlertDialogHeader>
			{/* Column below `lg`: three buttons overflow the narrow dialog, and `Button` clips labels silently. */}
			<AlertDialogFooter className="flex-col-reverse gap-3 space-x-0 sm:flex-col-reverse sm:space-x-0 lg:flex-row lg:flex-wrap lg:justify-end">
				<Button onClick={onCancel} variant="ghost">
					{t("cancel")}
				</Button>
				<Button onClick={onDiscard} variant="outline">
					{t("app-settings.diagnostics.discard")}
				</Button>
				<Button onClick={onSend} variant="primary">
					{t("app-settings.diagnostics.confirm.submit")}
				</Button>
			</AlertDialogFooter>
		</AlertDialogContent>
	</AlertDialog>
);

export default SendDiagnosticsConfirm;
