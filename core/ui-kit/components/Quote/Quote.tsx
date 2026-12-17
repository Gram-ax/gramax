import { cn } from "@core-ui/utils/cn";
import { Button, IconButton } from "@ui-kit/Button";
import { OverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

export interface QuoteProps {
	/** One line of what is quoted; the full text shows in a tooltip when it does not fit. */
	children: ReactNode;
	/** The quote leads to its source: the line becomes a text button. */
	onOpen?: () => void;
	onRemove?: () => void;
	/** The tooltip and the accessible name of the remove button. */
	removeLabel?: string;
	className?: string;
	"data-testid"?: string;
}

/** A quoted line over a message or a field: the agent chat's quote, a portal comment's quote or reply. */
export const Quote = ({ children, onOpen, onRemove, removeLabel, className, "data-testid": testId }: QuoteProps) => {
	const line = <OverflowTooltip className="block min-w-0 truncate">{children}</OverflowTooltip>;

	return (
		<div className={cn("flex min-w-0 items-center gap-1.5 text-xs text-muted", className)}>
			{/* The bar and the text keep one gap wherever the quote stands: a caller lays out the quote, not its inside. */}
			<div className="flex min-w-0 flex-1 items-center gap-1.5" data-quote-line>
				{/* A grey line on the left marks the quote, as in an article; one line high, not as high as a button. */}
				<span aria-hidden className="h-4 shrink-0 border-l-2 border-secondary-border" />
				{onOpen ? (
					<Button className="min-w-0 px-0" data-testid={testId} onClick={onOpen} size="xs" variant="text">
						{line}
					</Button>
				) : (
					<div className="min-w-0 flex-1" data-testid={testId}>
						{line}
					</div>
				)}
			</div>
			{onRemove && (
				<Tooltip>
					<TooltipTrigger asChild>
						<IconButton aria-label={removeLabel} icon="x" onClick={onRemove} size="xs" variant="text" />
					</TooltipTrigger>
					{removeLabel && <TooltipContent>{removeLabel}</TooltipContent>}
				</Tooltip>
			)}
		</div>
	);
};
