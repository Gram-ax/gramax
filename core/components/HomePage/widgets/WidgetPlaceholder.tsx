import { cn } from "@core-ui/utils/cn";
import { Icon } from "@ui-kit/Icon";
import type { ReactNode } from "react";

interface WidgetPlaceholderProps {
	icon: string;
	/** Half-row card: no room for the icon. */
	compact: boolean;
	children: ReactNode;
}

const WidgetPlaceholder = ({ icon, compact, children }: WidgetPlaceholderProps) => (
	<div
		className={cn(
			"flex flex-1 flex-col items-center justify-center gap-1 text-center text-muted",
			compact ? "px-4 py-1 text-xs" : "p-4 text-sm",
		)}
	>
		{!compact && <Icon icon={icon} size="lg" />}
		{children}
	</div>
);

export default WidgetPlaceholder;
