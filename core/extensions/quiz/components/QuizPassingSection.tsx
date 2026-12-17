import { ArticleSettingRow } from "@ext/item/actions/propsEditor/components/ArticleSettingRow";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import { QuizModeField } from "@ext/quiz/components/QuizModeField";
import { QuizPassThresholdField } from "@ext/quiz/components/QuizPassThresholdField";
import { QuizRetakeField } from "@ext/quiz/components/QuizRetakeField";
import { QuizTimeLimitField } from "@ext/quiz/components/QuizTimeLimitField";
import { SettingsSection } from "@ui-kit/SettingsWindow";
import { Switch } from "@ui-kit/Switch";
import type { UseFormReturn } from "react-hook-form";

interface QuizPassingSectionProps {
	form: UseFormReturn<PropsEditorFormValues>;
}

type QuizToggleName = "quiz.showAnswers" | "quiz.shuffleQuestions";

const QuizToggle = ({
	form,
	name,
	label,
}: {
	form: UseFormReturn<PropsEditorFormValues>;
	name: QuizToggleName;
	label: string;
}) => (
	<Switch
		aria-label={label}
		checked={form.watch(name)}
		onCheckedChange={(value) => form.setValue(name, value, { shouldDirty: true })}
		size="sm"
	/>
);

export const QuizPassingSection = ({ form }: QuizPassingSectionProps) => {
	const isSurvey = form.watch("quiz.mode") === "survey";

	return (
		<SettingsSection
			description={t("forms.article-edit-props.tab-descriptions.quiz")}
			title={t("forms.article-edit-props.tabs.quiz")}
		>
			<QuizModeField />
			{!isSurvey && (
				<ArticleSettingRow
					control={
						<QuizToggle form={form} label={t("quiz.settings.show-answers.title")} name="quiz.showAnswers" />
					}
					id="quiz.showAnswers"
					layout="inline"
				/>
			)}
			<QuizRetakeField form={form} />
			<QuizTimeLimitField form={form} />
			<ArticleSettingRow
				control={
					<QuizToggle
						form={form}
						label={t("quiz.settings.shuffle-questions.title")}
						name="quiz.shuffleQuestions"
					/>
				}
				id="quiz.shuffleQuestions"
				layout="inline"
			/>
			{!isSurvey && <QuizPassThresholdField />}
		</SettingsSection>
	);
};
