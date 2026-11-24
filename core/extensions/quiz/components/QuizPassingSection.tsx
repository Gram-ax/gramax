import { SectionContainer } from "@ext/catalog/actions/propsEditor/components/Sections/SectionContainer";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import { QuizModeField } from "@ext/quiz/components/QuizModeField";
import { QuizPassThresholdField } from "@ext/quiz/components/QuizPassThresholdField";
import SectionHeader from "@ext/settings/components/SectionHeader";
import { SwitchField } from "@ui-kit/Switch";
import type { UseFormReturn } from "react-hook-form";

interface QuizPassingSectionProps {
	form: UseFormReturn<PropsEditorFormValues>;
}

export const QuizPassingSection = ({ form }: QuizPassingSectionProps) => {
	const isSurvey = form.watch("quiz.mode") === "survey";

	return (
		<SectionContainer header={<SectionHeader title={t("forms.article-edit-props.tabs.quiz")} />}>
			<QuizModeField />
			{!isSurvey && (
				<SwitchField
					alignment="right"
					checked={form.watch("quiz.showAnswers")}
					className="justify-between"
					description={t("quiz.settings.show-answers.description")}
					label={t("quiz.settings.show-answers.title")}
					onCheckedChange={(value) => form.setValue("quiz.showAnswers", value, { shouldDirty: true })}
					size="sm"
				/>
			)}
			<SwitchField
				alignment="right"
				checked={form.watch("quiz.canRetake")}
				className="justify-between"
				description={t(
					isSurvey ? "quiz.settings.survey-retake.description" : "quiz.settings.retake.description",
				)}
				label={t(isSurvey ? "quiz.settings.survey-retake.title" : "quiz.settings.retake.title")}
				onCheckedChange={(value) => form.setValue("quiz.canRetake", value, { shouldDirty: true })}
				size="sm"
			/>
			<SwitchField
				alignment="right"
				checked={form.watch("quiz.shuffleQuestions")}
				className="justify-between"
				description={t("quiz.settings.shuffle-questions.description")}
				label={t("quiz.settings.shuffle-questions.title")}
				onCheckedChange={(value) => form.setValue("quiz.shuffleQuestions", value, { shouldDirty: true })}
				size="sm"
			/>
			{!isSurvey && <QuizPassThresholdField form={form} />}
		</SectionContainer>
	);
};
