import { cn } from "@core-ui/utils/cn";
import type { ReactNode } from "react";

/** The heading of a block of the merge request panel: changes, approvers, scheduled publication. */
export const MergeRequestSectionTitle = ({
	children,
	aside,
	className,
}: {
	children: ReactNode;
	/** On the right of the heading, such as a count. */
	aside?: ReactNode;
	className?: string;
}) => (
	<div
		className={cn("flex items-center justify-between px-2 py-1.5 pr-1.5 text-xs font-medium text-muted", className)}
	>
		<span className="whitespace-nowrap">{children}</span>
		{aside}
	</div>
);
