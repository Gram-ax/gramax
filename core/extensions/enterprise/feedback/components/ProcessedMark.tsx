import Date from "@components/Atoms/Date";
import type { ProcessedFields } from "@ext/enterprise/feedback/types";
import t from "@ext/localization/locale/translate";
import { Button, IconButton } from "@ui-kit/Button";
import { Tooltip, TooltipContent, TooltipText, TooltipTitle, TooltipTrigger } from "@ui-kit/Tooltip";
import { type ReactElement, type ReactNode, useState } from "react";

interface ProcessedMarkProps {
	processed: boolean;
	/** Who set the mark and when: a set mark names them in its tooltip. */
	mark?: ProcessedFields;
	/** Saves the mark at once; the change shows once it is saved, and a failure is said by whoever saves. */
	onMark: (processed: boolean) => Promise<boolean>;
	/** `icon` in a table's column and in the title of a discussion, as «reply» is; `button` in the header of a report
	 * panel, first of its buttons and of their size, with the same icon and the state in words («Не обработано» /
	 * «Обработано»), without a frame: it reads as the state, like a checkbox, not as an action. */
	view: "icon" | "button";
}

/** The mark is the same grey circle everywhere: empty while unprocessed, with a check once processed. */
const markIcon = (processed: boolean) => (processed ? "circle-check" : "circle");

/** «Обработано: <имя>» and when, for a mark that is set now. */
const ProcessedBy = ({ mark }: { mark: ProcessedFields }) => (
	<>
		<TooltipTitle>{t("article.feedback.comments.processed-by", { name: mark.processedBy.name })}</TooltipTitle>
		<TooltipText className="block">
			<Date date={mark.processedAt} />
		</TooltipText>
	</>
);

const WithTooltip = ({ content, children }: { content: ReactNode; children: ReactElement }) =>
	content ? (
		<Tooltip>
			<TooltipTrigger asChild>{children}</TooltipTrigger>
			<TooltipContent>{content}</TooltipContent>
		</Tooltip>
	) : (
		children
	);

/** The one «processed» mark of a discussion or a vote: the reports of GES and the readers' comments of the editor.
 * It saves at once and is locked while it saves. */
export const ProcessedMark = ({ processed, mark, onMark, view }: ProcessedMarkProps) => {
	const [saving, setSaving] = useState(false);
	const save = async (next: boolean) => {
		setSaving(true);
		try {
			await onMark(next);
		} finally {
			setSaving(false);
		}
	};
	const toggleLabel = t(
		processed ? "article.feedback.comments.mark-unprocessed" : "article.feedback.comments.mark-processed",
	);
	const markedBy = processed && mark?.processedAt && mark.processedBy && <ProcessedBy mark={mark} />;

	if (view === "button")
		return (
			<WithTooltip content={markedBy}>
				<Button
					aria-pressed={processed}
					disabled={saving}
					onClick={() => void save(!processed)}
					size="sm"
					startIcon={markIcon(processed)}
					variant="text"
				>
					{t(processed ? "article.feedback.comments.processed" : "article.feedback.comments.not-processed")}
				</Button>
			</WithTooltip>
		);

	return (
		<WithTooltip content={markedBy || toggleLabel}>
			<IconButton
				aria-label={toggleLabel}
				aria-pressed={processed}
				disabled={saving}
				icon={markIcon(processed)}
				onClick={() => void save(!processed)}
				size="xs"
				variant="text"
			/>
		</WithTooltip>
	);
};
