import t from "@ext/localization/locale/translate";
import { PanelHeaderButton } from "@ui-kit/FloatingPanel";

interface MarkAllProcessedButtonProps {
	toProcess: number;
	onMark: () => void;
}

/** «Mark all as processed» in the header of the readers' comments, without a badge: the tabs already count what is left. */
export const MarkAllProcessedButton = ({ toProcess, onMark }: MarkAllProcessedButtonProps) => (
	<PanelHeaderButton
		disabled={!toProcess}
		disabledReason={t("article.feedback.comments.all-processed")}
		icon="check-check"
		label={t("article.feedback.comments.mark-all-processed")}
		onClick={onMark}
		size="sm"
	/>
);
