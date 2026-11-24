import isNavigatorAvailable from "@core-ui/isNavigatorAvailable";
import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
import { isTouchClick, keepTooltipOpen } from "@core-ui/utils/copyTooltip";
import t from "@ext/localization/locale/translate";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type MouseEvent, type ReactNode, useCallback, useState } from "react";

export function CopyableInlineCode({ text, children }: { text: string; children: ReactNode }) {
	const [isCopied, setIsCopied] = useState(false);

	const onClickHandler = useCallback(
		(event: MouseEvent<HTMLSpanElement>) => {
			event.preventDefault();
			// On touch there is no tooltip to switch to "copied", so confirm with a popover.
			void tryCopyToClipboard(text, { showPopover: isTouchClick(event) }).then((copied) => setIsCopied(copied));
		},
		[text],
	);

	// The tooltip opens after a hover delay, so a quick click lands before it is shown.
	// Resetting on the way in instead of on open keeps that click's "copied" visible.
	const resetCopied = useCallback(() => setIsCopied(false), []);

	if (!isNavigatorAvailable())
		return (
			<span className="inline-code">
				<code>{children}</code>
			</span>
		);

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span
					className="inline-code"
					onClick={onClickHandler}
					onPointerDown={keepTooltipOpen}
					onPointerEnter={resetCopied}
				>
					<code>{children}</code>
				</span>
			</TooltipTrigger>
			<TooltipContent onPointerDownOutside={(event) => event.preventDefault()}>
				{isCopied ? t("copied") : t("click-to-copy")}
			</TooltipContent>
		</Tooltip>
	);
}

export default function Code({ children }: { children: string }) {
	return <CopyableInlineCode text={children}>{children}</CopyableInlineCode>;
}
