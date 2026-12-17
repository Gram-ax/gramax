import isNavigatorAvailable from "@core-ui/isNavigatorAvailable";
import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
import t from "@ext/localization/locale/translate";
import { translateTemplate } from "@ext/localization/locale/translateTemplate";
import IssueHref from "@ext/loggers/diagnostics/components/IssueHref";
import traceCode from "@ext/loggers/diagnostics/logic/traceCode";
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
import { CopyButton } from "@ui-kit/CopyButton";
import { InputGroup, InputGroupInput } from "@ui-kit/Input";

export interface DiagnosticsSentProps {
	/** Without the `trace-` prefix; it is added on display. */
	id: string;
	open?: boolean;
	onDone: () => void;
}

/** A code, not a link: there is no public page to open, and the code is read out to support. */
export const DiagnosticsSent = ({ id, onDone, open = true }: DiagnosticsSentProps) => {
	const code = traceCode(id);
	const canCopy = isNavigatorAvailable();

	const copyAndClose = async () => {
		await tryCopyToClipboard(code, { showPopover: false });
		onDone();
	};

	return (
		<AlertDialog open={open}>
			<AlertDialogContent onEscapeKeyDown={onDone} status="success">
				<AlertDialogHeader className="grid grid-cols-[0_1fr] items-start gap-y-4 has-[>svg]:grid-cols-[1.5rem_1fr] has-[>svg]:gap-x-4">
					<AlertDialogIcon icon="circle-check" />
					<AlertDialogTitle className="col-start-2 mb-0 text-left">
						{t("app-settings.diagnostics.sent.title")}
					</AlertDialogTitle>
					{/* `asChild`: a `<div>` inside the default `<p>` makes the browser close the paragraph early. */}
					<AlertDialogDescription asChild className="col-start-2 flex flex-col gap-3 text-left">
						<div>
							<span>{t("app-settings.diagnostics.sent.description")}</span>
							<InputGroup>
								<InputGroupInput className="font-mono" readOnly value={code} />
								<CopyButton className="mr-1" text={code} />
							</InputGroup>
							<span>
								{translateTemplate("app-settings.diagnostics.sent.instruction", {
									issue: <IssueHref traceId={id} />,
								})}
							</span>
						</div>
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<Button onClick={canCopy ? copyAndClose : onDone} variant="primary">
						{canCopy ? t("app-settings.diagnostics.sent.done") : t("close")}
					</Button>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
};

export default DiagnosticsSent;
