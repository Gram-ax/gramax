import isNavigatorAvailable from "@core-ui/isNavigatorAvailable";
import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
import { cn } from "@core-ui/utils/cn";
import { isTouchClick, keepTooltipOpen } from "@core-ui/utils/copyTooltip";
import t from "@ext/localization/locale/translate";
import { CopiedCheckIcon } from "@ui-kit/AnimatedIcon";
import { IconButton } from "@ui-kit/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type MouseEvent, useCallback, useState } from "react";

export interface CopyButtonProps {
	text: string;
	className?: string;
}

export const CopyButton = ({ className, text }: CopyButtonProps) => {
	const [copied, setCopied] = useState(false);

	const onClick = useCallback(
		(event: MouseEvent<HTMLButtonElement>) => {
			event.preventDefault();
			// A tooltip never opens on touch, so the popover is the only confirmation there.
			void tryCopyToClipboard(text, { showPopover: isTouchClick(event) }).then(setCopied);
		},
		[text],
	);

	// Reset on the way in, not on tooltip open: a quick click lands before the delayed tooltip shows.
	const resetCopied = useCallback(() => setCopied(false), []);

	// No clipboard API on an insecure origin or in an embedded webview.
	if (!isNavigatorAvailable()) return null;

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<IconButton
					// The tooltip is a sibling element, not the button's accessible name.
					aria-label={copied ? t("copied") : t("click-to-copy")}
					className={cn("p-1", className)}
					icon={copied ? CopiedCheckIcon : "copy"}
					iconClassName="size-4"
					onClick={onClick}
					onFocus={resetCopied}
					onPointerDown={keepTooltipOpen}
					onPointerEnter={resetCopied}
					size="xs"
					variant="text"
				/>
			</TooltipTrigger>
			<TooltipContent onPointerDownOutside={(event) => event.preventDefault()}>
				{copied ? t("copied") : t("click-to-copy")}
			</TooltipContent>
		</Tooltip>
	);
};

export default CopyButton;
