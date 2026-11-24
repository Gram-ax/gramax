import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { type MouseEvent, useId, useRef, useState } from "react";

interface HomeLayoutExitPopoverProps {
	children: JSX.Element;
	hasUnsavedChanges: boolean;
	isSaving?: boolean;
	onSave: () => unknown;
	onDiscard: () => void;
}

const HomeLayoutExitPopover = ({
	children,
	hasUnsavedChanges,
	isSaving = false,
	onSave,
	onDiscard,
}: HomeLayoutExitPopoverProps) => {
	const [open, setOpen] = useState(false);
	const [isPending, setIsPending] = useState(false);
	const pendingRef = useRef(false);
	const saveRef = useRef<HTMLButtonElement>(null);
	const titleId = useId();
	const descriptionId = useId();
	const blocked = isSaving || isPending;

	const changeOpen = (next: boolean) => {
		if (!blocked) setOpen(next);
	};

	const onTriggerClick = (event: MouseEvent) => {
		if (blocked || !hasUnsavedChanges) {
			event.preventDefault();
			if (!blocked) onDiscard();
		}
	};

	const save = async () => {
		if (pendingRef.current || isSaving) return;
		pendingRef.current = true;
		setIsPending(true);
		try {
			await onSave();
		} catch (error) {
			ErrorConfirmService.notify(
				error instanceof DefaultError
					? error
					: new DefaultError(
							t("app.error.command-failed.body"),
							error instanceof Error ? error : new Error(String(error)),
						),
			);
		} finally {
			pendingRef.current = false;
			setIsPending(false);
			setOpen(false);
		}
	};

	const discard = () => {
		if (blocked) return;
		onDiscard();
		setOpen(false);
	};

	return (
		<Popover onOpenChange={changeOpen} open={open}>
			<PopoverTrigger asChild onClick={onTriggerClick}>
				{children}
			</PopoverTrigger>
			<PopoverContent
				align="end"
				aria-describedby={descriptionId}
				aria-labelledby={titleId}
				className="flex flex-col gap-3 p-3"
				onClick={(event) => event.stopPropagation()}
				onFocusOutside={(event) => event.preventDefault()}
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					saveRef.current?.focus();
				}}
				role="alertdialog"
			>
				<div className="grid gap-x-2 gap-y-1">
					<div className="text-sm font-semibold text-primary-fg" id={titleId}>
						{t("confirmation.discard-homepage-changes.title")}
					</div>
					<div className="text-xs text-muted" id={descriptionId}>
						{t("confirmation.discard-homepage-changes.body")}
					</div>
				</div>
				<div className="flex justify-end gap-2">
					<Button
						disabled={blocked}
						onClick={discard}
						size="sm"
						status="warning"
						type="button"
						variant="outline"
					>
						{t("confirmation.discard-homepage-changes.buttons.secondary")}
					</Button>
					<Button disabled={blocked} onClick={() => void save()} ref={saveRef} size="sm" type="button">
						{t("confirmation.discard-homepage-changes.buttons.primary")}
					</Button>
				</div>
			</PopoverContent>
		</Popover>
	);
};

export default HomeLayoutExitPopover;
