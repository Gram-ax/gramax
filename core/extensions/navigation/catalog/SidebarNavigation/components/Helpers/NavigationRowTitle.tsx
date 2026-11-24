import { NAVIGATION_ROW_SELECTOR } from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

interface NavigationRowTitleProps {
	children: ReactNode;
	className?: string;
}

export const NavigationRowTitle = ({ children, className }: NavigationRowTitleProps) => (
	<TextOverflowTooltip
		className={className}
		disableHoverableContent
		offsetBoundarySelector={NAVIGATION_ROW_SELECTOR}
		side="right"
	>
		{children}
	</TextOverflowTooltip>
);
