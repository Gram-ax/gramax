import { getEditorStore } from "@core-ui/stores/EditorStore";
import { ArticleSettingField } from "@ext/item/actions/propsEditor/components/ArticleSettingRow";
import { getQuizBlocksCount } from "@ext/quiz/logic/getQuizBlocksCount";
import { Slider, SliderRange, SliderThumb, SliderTrack } from "@ui-kit/Slider";
import { useMemo } from "react";

export const QuizPassThresholdField = () => {
	const quizBlocksCount = useMemo(() => getQuizBlocksCount(getEditorStore().editor?.getJSON()), []);

	return (
		<ArticleSettingField
			id="quiz.countOfCorrectAnswers"
			render={(field) => (
				<div className="flex items-center gap-4">
					<Slider
						className="flex-1"
						defaultValue={[quizBlocksCount]}
						max={quizBlocksCount}
						min={0}
						onValueChange={(value) => field.onChange(value[0])}
						value={[field.value || 0]}
					>
						<SliderTrack>
							<SliderRange />
						</SliderTrack>
						<SliderThumb />
					</Slider>
					<output className="shrink-0 text-sm tabular-nums text-primary-fg">
						{field.value || 0}/{quizBlocksCount}
					</output>
				</div>
			)}
		/>
	);
};
