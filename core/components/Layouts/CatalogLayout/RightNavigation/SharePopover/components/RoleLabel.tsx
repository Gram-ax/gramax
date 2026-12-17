import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import { OfflineTooltip } from "./OfflineTooltip";

export const RoleLabel = ({ children }: { children: ReactNode }) => (
	<TextOverflowTooltip className="block min-w-0 pr-2.5 text-right text-xs text-muted-foreground">
		{children}
	</TextOverflowTooltip>
);

export const OfflineRoleLabel = ({ children, isOffline }: { children: ReactNode; isOffline: boolean }) => (
	<OfflineTooltip disabled={isOffline}>
		<RoleLabel>{children}</RoleLabel>
	</OfflineTooltip>
);
