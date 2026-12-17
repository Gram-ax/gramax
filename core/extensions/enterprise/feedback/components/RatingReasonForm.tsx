import { REASON_MAX_LENGTH } from "@ext/enterprise/feedback/logic/articleRating";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { AutogrowTextarea } from "@ui-kit/Textarea";
import { Tooltip, TooltipContent, TooltipShortcut, TooltipTrigger } from "@ui-kit/Tooltip";
import { useState } from "react";

interface RatingReasonFormProps {
	saving: boolean;
	onSend: (reason: string) => void;
}

/** After a low mark: what is wrong with the article. Only the reports of GES show it, the discussion does not. */
export const RatingReasonForm = ({ saving, onSend }: RatingReasonFormProps) => {
	const [reason, setReason] = useState("");
	const text = reason.trim();
	const send = () => {
		if (text && !saving) onSend(text);
	};

	return (
		<form
			className="flex basis-full flex-col items-end gap-2"
			onSubmit={(event) => {
				event.preventDefault();
				send();
			}}
		>
			<AutogrowTextarea
				aria-label={t("article.feedback.rating.reason.placeholder")}
				maxLength={REASON_MAX_LENGTH}
				onChange={(event) => setReason(event.target.value)}
				// Sent as a comment is, with the same keys and the same tooltip (CommentFooter).
				onKeyDown={(event) => {
					if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
					event.preventDefault();
					send();
				}}
				placeholder={t("article.feedback.rating.reason.placeholder")}
				value={reason}
			/>
			<Tooltip>
				<TooltipTrigger asChild>
					<Button
						disabled={saving || !text}
						iconClassName={saving ? "animate-spin" : undefined}
						size="sm"
						startIcon={saving ? "loader-circle" : "send"}
						type="submit"
					>
						{t("article.feedback.rating.reason.send")}
					</Button>
				</TooltipTrigger>
				<TooltipContent>
					<div className="flex items-center gap-2">
						{t("send")}
						<TooltipShortcut className="p-0" value="Mod-Enter" />
					</div>
				</TooltipContent>
			</Tooltip>
		</form>
	);
};
