import t from "@ext/localization/locale/translate";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

export const OfflineTooltip = ({ children, disabled }: { children: ReactNode; disabled: boolean }) => {
	if (!disabled) return <>{children}</>;
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span className="contents">{children}</span>
			</TooltipTrigger>
			<TooltipContent>{t("catalog.share.share-toggle.access.offline")}</TooltipContent>
		</Tooltip>
	);
};
