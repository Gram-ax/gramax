import { ReportText } from "./ReportText";
import type { ReportArticleNames } from "./reportTypes";

export const titlePathText = (titles: string[]): string => titles.filter(Boolean).join(" › ");

interface ArticleTitlesProps {
	names: ReportArticleNames;
	/** The catalog title opens the path when the table has no column of its own for it. */
	withCatalog: boolean;
}

export const ArticleTitles = ({ names, withCatalog }: ArticleTitlesProps) => {
	const title = names.title || names.article;
	const path = titlePathText(withCatalog ? [names.catalogTitle, ...names.titlePath] : names.titlePath);

	return (
		// A long path is cut with a tooltip, not left to push the date and the status out of the table.
		<div className="flex min-w-0 max-w-72 flex-col items-start text-left">
			<ReportText className="font-medium">{title}</ReportText>
			{path && <ReportText className="text-xs text-muted">{path}</ReportText>}
		</div>
	);
};
