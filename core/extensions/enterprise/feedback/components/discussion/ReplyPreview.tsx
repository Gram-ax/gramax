import t from "@ext/localization/locale/translate";
import { Quote } from "@ui-kit/Quote";

interface ReplyPreviewProps {
	authorName: string;
	text: string;
	deleted: boolean;
	onCancel?: () => void;
}

export const ReplyPreview = ({ authorName, text, deleted, onCancel }: ReplyPreviewProps) => (
	<Quote onRemove={onCancel} removeLabel={t("cancel")}>
		{deleted ? (
			t("article.feedback.comments.deleted")
		) : (
			<>
				<span className="font-medium text-primary-fg">{authorName}</span> {text}
			</>
		)}
	</Quote>
);
