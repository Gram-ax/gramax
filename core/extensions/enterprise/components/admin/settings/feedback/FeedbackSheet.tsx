import { cn } from "@core-ui/utils/cn";
import { SheetComponent } from "@ext/enterprise/components/admin/ui-kit/SheetComponent";
import { ProcessedMark } from "@ext/enterprise/feedback/components/ProcessedMark";
import t from "@ext/localization/locale/translate";
import { SettingsRowContent, settingsLabelClassName, settingsRowClassName } from "@ext/settings/components/shared";
import { Button } from "@ui-kit/Button";
import { ConfirmPopover } from "@ui-kit/ConfirmPopover";
import { type ReactNode, useRef } from "react";
import { ArticleSheetTitle } from "./ArticleSheetTitle";
import { titlePathText } from "./ArticleTitles";
import { articlePortalUrl } from "./portalLink";
import type { ProcessedRow, ReportArticleNames } from "./reportTypes";

interface ReportSheetRowProps {
	label: string;
	children: ReactNode;
	/** Under the label, the whole width: `text` is a long text with paragraphs, on the right edge as every value;
	 * `block` is a block that lays itself out, as the discussion. */
	stacked?: "text" | "block";
}

const rowControl = (children: ReactNode, stacked: ReportSheetRowProps["stacked"]) => {
	if (stacked === "block") return children;
	if (stacked === "text") return <div className="whitespace-pre-wrap break-words text-right text-sm">{children}</div>;
	return <div className="flex max-w-80 flex-col items-end break-words text-right text-sm">{children}</div>;
};

/** A value of a report panel, laid out as a row of the settings: the label on the left, the value on the right. */
export const ReportSheetRow = ({ label, children, stacked }: ReportSheetRowProps) => (
	<div className={cn(settingsRowClassName, "first:pt-0")}>
		<SettingsRowContent
			control={rowControl(children, stacked)}
			label={<span className={settingsLabelClassName}>{label}</span>}
			layout={stacked ? "stacked" : "inline"}
		/>
	</div>
);

interface FeedbackSheetProps<T extends ReportArticleNames & ProcessedRow> {
	title: string;
	/** The vote or the discussion; none closes the panel. */
	row: T | null;
	onClose: () => void;
	onMark: (processed: boolean) => Promise<boolean>;
	/** Deletes the vote or the discussion after a confirmation that names it, as the selected rows are deleted. */
	deletion?: { title: string; description: string; onDelete: () => Promise<boolean> };
	children: (row: T) => ReactNode;
}

/** The panel of a vote or a discussion of a report: the way to the article, its deletion and «processed» mark in the
 * header, as an archived group has «Восстановить» there; then the article and what the panel is about. */
export const FeedbackSheet = <T extends ReportArticleNames & ProcessedRow>({
	title,
	row,
	onClose,
	onMark,
	deletion,
	children,
}: FeedbackSheetProps<T>) => {
	// The panel keeps what it showed while it slides away.
	const last = useRef(row);
	if (row) last.current = row;
	const shown = row ?? last.current;

	return (
		<SheetComponent
			confirmButton={
				shown && (
					<>
						{deletion && (
							<ConfirmPopover
								confirmText={t("delete")}
								description={deletion.description}
								icon="info"
								onConfirm={() => deletion.onDelete()}
								status="error"
								title={deletion.title}
							>
								<Button size="sm" startIcon="trash" variant="outline">
									{t("delete")}
								</Button>
							</ConfirmPopover>
						)}
					</>
				)
			}
			isOpen={Boolean(row)}
			onOpenChange={(open) => !open && onClose()}
			sheetContent={
				shown && (
					<div className="flex flex-col">
						<ReportSheetRow label={t("enterprise.admin.feedback.report.article")}>
							<span>{shown.title || shown.article}</span>
							<span className="text-xs text-muted">
								{titlePathText([shown.catalogTitle, ...shown.titlePath])}
							</span>
						</ReportSheetRow>
						{children(shown)}
					</div>
				)
			}
			title={
				<ArticleSheetTitle
					href={shown && articlePortalUrl(shown)}
					mark={
						shown && (
							<ProcessedMark mark={shown} onMark={onMark} processed={shown.processed} view="button" />
						)
					}
					title={title}
				/>
			}
		/>
	);
};
