import { NAVIGATION_ROW_SELECTOR } from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

/**
 * As wide as the narrowest left navigation (`LEFT_NAV_MIN_WIDTH`), so the tooltip reads as the column's
 * continuation and covers less of the article; replaces the tooltip's own `max-w-xs` through tailwind-merge.
 */
const NAVIGATION_TOOLTIP_WIDTH = "max-w-60";

/** The full title of a navigation row, shown on the right of the row when the row cuts it off. */
export const NavigationTitleTooltip = ({ children, className }: { children: ReactNode; className?: string }) => (
	<TextOverflowTooltip
		className={className}
		offsetBoundarySelector={NAVIGATION_ROW_SELECTOR}
		side="right"
		tooltipClassName={NAVIGATION_TOOLTIP_WIDTH}
	>
		{children}
	</TextOverflowTooltip>
);
