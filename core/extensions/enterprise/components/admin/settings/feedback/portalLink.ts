import type { ReportArticleNames } from "./reportTypes";

export const articlePortalUrl = ({ portalUrl, catalog, article }: ReportArticleNames): string | null =>
	portalUrl && `${portalUrl}/${encodeURI(`${catalog}/${article}`)}`;
