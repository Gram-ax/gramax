import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useState } from "react";

/** The area of the button that tells the volume and the time left on hover; it lets the pointer through while there is nothing to tell. */
export const PublishTransferHint = ({ hint }: { hint: string }) => {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<Tooltip onOpenChange={setIsOpen} open={isOpen && !!hint}>
			<TooltipTrigger asChild>
				<span
					className="absolute inset-y-0 left-0 right-8 data-[active=false]:pointer-events-none"
					data-active={!!hint}
					data-testid="publish-hint-area"
				/>
			</TooltipTrigger>
			<TooltipContent>{hint}</TooltipContent>
		</Tooltip>
	);
};
