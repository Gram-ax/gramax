import t from "@ext/localization/locale/translate";
import { range, ScaleButtons } from "@ext/markdown/elements/answer/render/components/ScaleAnswerInput";
import { useIsSurvey } from "@ext/quiz/hooks/useIsSurvey";
import { resolveNumericSettings } from "@ext/quiz/logic/numericAnswer";
import { EndLabels } from "./EndLabels";
import type { QuestionInputEditorProps } from "./types";
import { useQuestionSettingsUpdate } from "./useQuestionSettingsUpdate";

export const ScaleCardEditor = (props: QuestionInputEditorProps) => {
	const isSurvey = useIsSurvey();
	const update = useQuestionSettingsUpdate(props);
	const { attrs } = props.node;
	const settings = resolveNumericSettings("scale", { min: attrs.min ?? undefined, max: attrs.max ?? undefined });

	return (
		<div className="flex flex-col gap-1.5">
			<ScaleButtons
				disabled={isSurvey}
				isCorrected={attrs.correctValue == null ? undefined : true}
				label={t("editor.question.scale.mark-correct")}
				onChange={(value) => update({ correctValue: value ?? null })}
				value={attrs.correctValue ?? undefined}
				values={range(settings.min, settings.max)}
			/>
			<EndLabels node={props.node} onChange={update} />
		</div>
	);
};
