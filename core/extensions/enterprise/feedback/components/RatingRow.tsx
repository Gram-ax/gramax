import { RatingReasonForm } from "@ext/enterprise/feedback/components/RatingReasonForm";
import { SignInLine } from "@ext/enterprise/feedback/components/SignInLine";
import { RATING_VALUES } from "@ext/enterprise/feedback/logic/articleRating";
import { useArticleRating } from "@ext/enterprise/feedback/logic/useArticleRating";
import t from "@ext/localization/locale/translate";
import { RatingIcons } from "@ext/markdown/elements/answer/render/components/RatingAnswerInput";
import { Button } from "@ui-kit/Button";

interface MarksProps {
	label: string;
	mine: number | null;
	saving: boolean;
	rate: (value: number) => void;
}

const Stars = ({ label, mine, saving, rate }: MarksProps) => (
	<RatingIcons
		disabled={saving}
		label={label}
		max={RATING_VALUES.scale.length}
		onChange={(value) => {
			// Pressing the chosen star again clears it in the quiz; an article's mark is never taken back.
			if (value !== undefined) rate(value);
		}}
		size="md"
		value={mine ?? undefined}
	/>
);

const YES = 1;
const NO = 0;

const YesNo = ({ mine, saving, rate }: MarksProps) => (
	<>
		{[
			{ value: YES, icon: "thumbs-up" as const, label: t("article.feedback.rating.yes") },
			{ value: NO, icon: "thumbs-down" as const, label: t("article.feedback.rating.no") },
		].map(({ value, icon, label }) => (
			<Button
				aria-pressed={mine === value}
				disabled={saving}
				key={value}
				onClick={() => rate(value)}
				size="sm"
				startIcon={icon}
				variant={mine === value ? "secondary" : "outline"}
			>
				{label}
			</Button>
		))}
	</>
);

export const RatingRow = () => {
	const { state, mine, thanked, asking, saving, rate, explain } = useArticleRating();

	if (!state || state.kind === "off") return null;
	if (state.kind === "guest") return <SignInLine />;

	const scale = state.rating.kind === "scale";
	const question = t(scale ? "article.feedback.rating.question" : "article.feedback.rating.question-yes-no");
	const Marks = scale ? Stars : YesNo;

	return (
		<>
			<div className="flex flex-wrap items-center gap-2">
				<span className="text-sm text-muted">{thanked ? t("article.feedback.rating.thanks") : question}</span>
				<Marks label={question} mine={mine} rate={(value) => void rate(value)} saving={saving} />
			</div>
			{asking && <RatingReasonForm onSend={(reason) => void explain(reason)} saving={saving} />}
		</>
	);
};
