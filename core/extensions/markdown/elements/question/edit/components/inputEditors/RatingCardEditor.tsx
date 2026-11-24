import t from "@ext/localization/locale/translate";
import { RatingIcons } from "@ext/markdown/elements/answer/render/components/RatingAnswerInput";
import { useIsSurvey } from "@ext/quiz/hooks/useIsSurvey";
import { resolveNumericSettings } from "@ext/quiz/logic/numericAnswer";
import { EndLabels } from "./EndLabels";
import type { QuestionInputEditorProps } from "./types";
import { useQuestionSettingsUpdate } from "./useQuestionSettingsUpdate";

export const RatingCardEditor = (props: QuestionInputEditorProps) => {
	const isSurvey = useIsSurvey();
	const update = useQuestionSettingsUpdate(props);
	const { attrs } = props.node;
	const settings = resolveNumericSettings("rating", { max: attrs.max ?? undefined, step: attrs.step ?? undefined });

	return (
		<div className="flex w-fit max-w-full flex-col gap-1.5">
			<RatingIcons
				disabled={isSurvey}
				icon={attrs.icon ?? undefined}
				label={t("editor.question.scale.mark-correct")}
				max={settings.max}
				onChange={(value) =>
					update(value === undefined ? { correctValue: null, correctMax: null } : { correctValue: value })
				}
				step={settings.step}
				value={isSurvey ? undefined : (attrs.correctValue ?? undefined)}
			/>
			<EndLabels node={props.node} onChange={update} />
		</div>
	);
};
