import { ArticleTooltip, useArticleTooltip } from "@core-ui/ContextServices/ArticleTooltip";
import type { ReactNode } from "react";

export const AgentChatTooltipProvider = ({ children }: { children: ReactNode }) => {
	const value = useArticleTooltip({ withMarkData: true });

	return <ArticleTooltip.Provider value={value}>{children}</ArticleTooltip.Provider>;
};
