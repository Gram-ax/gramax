import { getEditorStore } from "@core-ui/stores/EditorStore";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import { getQuizBlocksCount } from "@ext/quiz/logic/getQuizBlocksCount";
import { FormField } from "@ui-kit/Form";
import { Slider, SliderRange, SliderThumb, SliderTrack } from "@ui-kit/Slider";
import { useMemo } from "react";
import type { UseFormReturn } from "react-hook-form";

interface QuizPassThresholdFieldProps {
	form: UseFormReturn<PropsEditorFormValues>;
}

export const QuizPassThresholdField = ({ form }: QuizPassThresholdFieldProps) => {
	const quizBlocksCount = useMemo(() => getQuizBlocksCount(getEditorStore().editor?.getJSON()), []);

	return (
		<FormField
			control={({ field }) => (
				<div className="flex flex-col gap-4 relative">
					<output
						className="text-md font-normal text-right tabular-nums text-primary-fg absolute"
						style={{ right: 0, bottom: "0.65rem" }}
					>
						{field.value || 0}/{quizBlocksCount}
					</output>
					<Slider
						defaultValue={[quizBlocksCount]}
						max={quizBlocksCount}
						min={0}
						onValueChange={(value) =>
							form.setValue("quiz.countOfCorrectAnswers", value[0], { shouldDirty: true })
						}
						value={[field.value || 0]}
					>
						<SliderTrack>
							<SliderRange />
						</SliderTrack>
						<SliderThumb />
					</Slider>
				</div>
			)}
			description={t("quiz.settings.precent-of-correct-answers.description")}
			labelClassName="w-72"
			layout="vertical"
			name="quiz.countOfCorrectAnswers"
			title={t("quiz.settings.precent-of-correct-answers.title")}
		/>
	);
};
