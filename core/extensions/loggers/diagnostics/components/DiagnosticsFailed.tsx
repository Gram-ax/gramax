import t from "@ext/localization/locale/translate";
import { translateTemplate } from "@ext/localization/locale/translateTemplate";
import IssueHref from "@ext/loggers/diagnostics/components/IssueHref";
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

export interface DiagnosticsFailedProps {
	open?: boolean;
	onClose: () => void;
	onSave: () => void;
}

/** Shown when the receiver is unreachable: the archive is saved by hand instead. */
export const DiagnosticsFailed = ({ onClose, onSave, open = true }: DiagnosticsFailedProps) => (
	<AlertDialog open={open}>
		<AlertDialogContent onEscapeKeyDown={onClose} status="warning">
			<AlertDialogHeader className="grid grid-cols-[0_1fr] items-start gap-y-4 has-[>svg]:grid-cols-[1.5rem_1fr] has-[>svg]:gap-x-4">
				<AlertDialogIcon icon="triangle-alert" />
				<AlertDialogTitle className="col-start-2 mb-0 text-left">
					{t("app-settings.diagnostics.failed.title")}
				</AlertDialogTitle>
				<AlertDialogDescription className="col-start-2 flex flex-col gap-3 text-left">
					<span>{t("app-settings.diagnostics.failed.description")}</span>
					<span>
						{translateTemplate("app-settings.diagnostics.failed.instruction", { issue: <IssueHref /> })}
					</span>
				</AlertDialogDescription>
			</AlertDialogHeader>
			<AlertDialogFooter>
				<Button onClick={onClose} variant="outline">
					{t("close")}
				</Button>
				<Button onClick={onSave} startIcon="download" variant="primary">
					{t("app-settings.diagnostics.failed.save")}
				</Button>
			</AlertDialogFooter>
		</AlertDialogContent>
	</AlertDialog>
);

export default DiagnosticsFailed;
