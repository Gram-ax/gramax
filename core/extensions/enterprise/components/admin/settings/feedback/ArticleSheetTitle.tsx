import resolveModule from "@app/resolveModule/frontend";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

interface ArticleSheetTitleProps {
	title: string;
	href: string | null;
	/** The state of the record, first of the panel's buttons. */
	mark?: ReactNode;
}

/** The title of an article's report panel with the way to the article right next to it. */
export const ArticleSheetTitle = ({ title, href, mark }: ArticleSheetTitleProps) => (
	<div className="flex min-w-0 items-center justify-between gap-3">
		<TextOverflowTooltip className="min-w-0 flex-1">{title}</TextOverflowTooltip>
		{mark}
		{href && (
			<Button
				className="shrink-0"
				data-testid="open-article"
				onClick={() => void resolveModule("openInWeb")(href)}
				size="sm"
				startIcon="external-link"
				variant="outline"
			>
				{t("enterprise.admin.feedback.report.open-article")}
			</Button>
		)}
	</div>
);
