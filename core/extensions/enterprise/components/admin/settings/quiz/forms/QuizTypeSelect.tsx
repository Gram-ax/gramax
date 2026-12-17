import t from "@ext/localization/locale/translate";
import type { QuizMode } from "@ext/quiz/models/types";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@ui-kit/Select";

const ALL = "all";

interface QuizTypeSelectProps {
	value: QuizMode | null;
	disabled: boolean;
	onChange: (value: QuizMode | null) => void;
}

export const QuizTypeSelect = ({ value, disabled, onChange }: QuizTypeSelectProps) => {
	const labels = {
		[ALL]: t("enterprise.admin.quiz.forms.type-all"),
		test: t("enterprise.admin.quiz.forms.type-tests"),
		survey: t("enterprise.admin.quiz.forms.type-surveys"),
	};
	return (
		<Select
			disabled={disabled}
			onValueChange={(next) => onChange(next === ALL ? null : (next as QuizMode))}
			value={value ?? ALL}
		>
			<SelectTrigger className="w-auto shrink-0 gap-2 whitespace-nowrap">
				<span className="text-muted">{t("enterprise.admin.quiz.forms.type")}</span>
				{labels[value ?? ALL]}
			</SelectTrigger>
			<SelectContent className="font-sans font-normal">
				{Object.entries(labels).map(([key, label]) => (
					<SelectItem key={key} value={key}>
						{label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
};
