import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import { AlertDialogContent } from "@ui-kit/AlertDialog/AlertDialogContent";
import { AlertDialogIcon } from "@ui-kit/AlertDialog/AlertDialogIcon";
import { Button, LoadingButtonTemplate } from "@ui-kit/Button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@ui-kit/Collapsible";
import { Progress } from "@ui-kit/Progress";
import {
	AlertDialog,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogPrimitiveCancel,
	AlertDialogTitle,
} from "ics-ui-kit/components/alert-dialog";
import { type ComponentProps, type ReactNode, useRef, useState } from "react";

export type AlertProgressConfirmProps = {
	open: boolean;
	/** While true the confirm button shows its loading template; without `onStop` the dialog refuses to close. */
	running: boolean;

	status?: ComponentProps<typeof AlertDialogContent>["status"];
	icon: IconCode;
	title: ReactNode;
	/** Rows of the body. A fragment's children each become a row of the same rhythm. */
	description: ReactNode;

	/** Contents of the disclosure under the body; without it no disclosure is rendered. */
	details?: ReactNode;
	detailsText?: string;

	/** A closing row, kept under the disclosure. */
	note?: ReactNode;

	/** 0–100. */
	progress?: number;
	progressText?: ReactNode;

	/** Without a confirm action the cancel becomes the main one. */
	confirmText?: string;
	onConfirm?: () => void;
	/** Hands the main role to the secondary action; the body says why. */
	confirmDisabled?: boolean;

	secondaryText?: string;
	onSecondary?: () => void;

	cancelText: string;
	onCancel: () => void;

	/** While running, the cancel and Esc stop the action instead of being refused. */
	stopText?: string;
	onStop?: () => void;
};

export const AlertProgressConfirm = (props: AlertProgressConfirmProps) => {
	const {
		open,
		running,
		status,
		icon,
		title,
		description,
		details,
		detailsText,
		note,
		progress,
		progressText,
		confirmText,
		onConfirm,
		confirmDisabled,
		secondaryText,
		onSecondary,
		cancelText,
		onCancel,
		stopText,
		onStop,
	} = props;

	const [detailsOpen, setDetailsOpen] = useState(false);
	const cancelRef = useRef<HTMLButtonElement>(null);
	const hasConfirm = !!onConfirm;
	const stoppable = running && !!onStop;

	const confirm = () => {
		if (onStop) cancelRef.current?.focus();
		onConfirm();
	};

	return (
		<AlertDialog
			onOpenChange={(next) => {
				if (next) return;
				if (!running) onCancel();
				else onStop?.();
			}}
			open={open}
		>
			<AlertDialogContent
				onEscapeKeyDown={(event) => {
					if (!running) return;
					event.preventDefault();
					onStop?.();
				}}
				status={status}
			>
				{/* The kit's header centres below `lg`, which breaks in a narrow desktop window. `min-w-0`: a grid
				    item refuses to shrink below its widest child, and a long path would push the track out. */}
				<AlertDialogHeader className="grid min-w-0 grid-cols-[0_minmax(0,1fr)] items-start gap-y-4 has-[>svg]:grid-cols-[1.5rem_minmax(0,1fr)] has-[>svg]:gap-x-4">
					<AlertDialogIcon icon={icon} />
					<AlertDialogTitle className="col-start-2 mb-0 text-left">{title}</AlertDialogTitle>
					<AlertDialogDescription asChild className="col-start-2 text-left text-primary-fg">
						<div className="flex min-w-0 flex-col gap-3">
							{description}
							{details && (
								<Collapsible onOpenChange={setDetailsOpen} open={detailsOpen}>
									<CollapsibleTrigger asChild>
										{/* `h-auto p-0` strips the button box: the trigger reads as a line of the body,
										    at the body's own size. */}
										<Button
											className="h-auto p-0 font-normal"
											endIcon={detailsOpen ? "chevron-up" : "chevron-down"}
											variant="link"
										>
											{detailsText}
										</Button>
									</CollapsibleTrigger>
									{/* The panel may carry no class that sets `display`: Radix hides it with `[hidden]`
									    alone, and any author `display` outranks that user-agent rule, so the panel would
									    stay laid out and replay its closing animation — layout goes on the wrapper. */}
									<CollapsibleContent>
										<div className="flex min-w-0 flex-col gap-2 pt-3">{details}</div>
									</CollapsibleContent>
								</Collapsible>
							)}
							{note}
							{progress !== undefined && (
								<div className="flex flex-col gap-2">
									<Progress instant size="sm" value={progress} />
									{progressText && <p>{progressText}</p>}
								</div>
							)}
						</div>
					</AlertDialogDescription>
				</AlertDialogHeader>
				{/* The kit's footer stacks only below the `sm` viewport, but a dialog can be narrow in a wide window. */}
				<AlertDialogFooter className="min-w-0 flex-wrap gap-3 sm:justify-end sm:space-x-0">
					<AlertDialogPrimitiveCancel asChild>
						<Button
							className="whitespace-nowrap"
							disabled={running && !stoppable}
							ref={cancelRef}
							variant={hasConfirm ? "outline" : "primary"}
						>
							{stoppable ? stopText : cancelText}
						</Button>
					</AlertDialogPrimitiveCancel>
					{onSecondary && !running && (
						<Button
							className="whitespace-nowrap"
							onClick={onSecondary}
							variant={hasConfirm && confirmDisabled ? "primary" : "outline"}
						>
							{secondaryText}
						</Button>
					)}
					{hasConfirm &&
						(running ? (
							<LoadingButtonTemplate className="whitespace-nowrap" text={confirmText} variant="primary" />
						) : (
							<Button
								className="whitespace-nowrap"
								disabled={confirmDisabled}
								onClick={confirm}
								variant={confirmDisabled ? "outline" : "primary"}
							>
								{confirmText}
							</Button>
						))}
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
};
