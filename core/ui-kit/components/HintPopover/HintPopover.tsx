import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Checkbox } from "@ui-kit/Checkbox";
import { Popover, PopoverAnchor, PopoverContent } from "@ui-kit/Popover";
import { type ComponentProps, type ReactElement, type ReactNode, useId, useRef, useState } from "react";
import type { HintId } from "./HintsStore";
import { useHint } from "./useHint";

export type HintPopoverProps = Pick<ComponentProps<typeof PopoverContent>, "side" | "align"> & {
	id: HintId;
	when: boolean;
	title: ReactNode;
	description: ReactNode;
	children: ReactElement | ((open: boolean) => ReactElement);
};

export const HintPopover = (props: HintPopoverProps) => {
	const { id, when, title, description, side = "top", align = "start", children } = props;

	const { open, dismiss } = useHint(id, when);
	const anchorRef = useRef<HTMLDivElement>(null);
	const contentRef = useRef<HTMLDivElement>(null);
	const [doNotShowAgain, setDoNotShowAgain] = useState(false);
	const titleId = useId();
	const descriptionId = useId();
	const checkboxId = useId();

	const close = () => dismiss(doNotShowAgain);

	return (
		<Popover onOpenChange={(next) => !next && close()} open={open}>
			<PopoverAnchor asChild ref={anchorRef}>
				{typeof children === "function" ? children(open) : children}
			</PopoverAnchor>
			<PopoverContent
				align={align}
				aria-describedby={descriptionId}
				aria-labelledby={titleId}
				className="flex w-80 flex-col gap-3 p-3"
				data-testid="hint-popover"
				onCloseAutoFocus={(event) => event.preventDefault()}
				onEscapeKeyDown={(event) => {
					if (!contentRef.current?.contains(document.activeElement)) event.preventDefault();
				}}
				onFocusOutside={(event) => event.preventDefault()}
				onOpenAutoFocus={(event) => event.preventDefault()}
				onPointerDownOutside={(event) => {
					if (!anchorRef.current?.contains(event.target as Node)) event.preventDefault();
				}}
				ref={contentRef}
				role="dialog"
				side={side}
				sideOffset={8}
			>
				<div className="flex flex-col gap-1">
					<div className="text-sm font-semibold text-primary-fg" id={titleId}>
						{title}
					</div>
					<div className="text-xs text-muted" id={descriptionId}>
						{description}
					</div>
				</div>
				<div className="flex items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						<Checkbox
							checked={doNotShowAgain}
							id={checkboxId}
							onCheckedChange={(checked) => setDoNotShowAgain(checked === true)}
							size="sm"
						/>
						<label className="cursor-pointer whitespace-nowrap text-xs text-muted" htmlFor={checkboxId}>
							{t("do-not-show-again")}
						</label>
					</div>
					<Button className="shrink-0" onClick={close} size="sm" type="button" variant="outline">
						{t("ok")}
					</Button>
				</div>
			</PopoverContent>
		</Popover>
	);
};
