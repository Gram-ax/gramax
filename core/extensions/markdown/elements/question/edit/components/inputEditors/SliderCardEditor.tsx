import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { useIsSurvey } from "@ext/quiz/hooks/useIsSurvey";
import {
	formatNumericValue,
	numericValueSchema,
	parseNumberInput,
	resolveNumericSettings,
} from "@ext/quiz/logic/numericAnswer";
import { Slider, SliderRange, SliderThumb, SliderTrack } from "@ui-kit/Slider";
import { useState } from "react";
import { InlineValueInput } from "./InlineValueInput";
import type { QuestionInputEditorProps } from "./types";
import { useQuestionSettingsUpdate } from "./useQuestionSettingsUpdate";

export const SliderCardEditor = (props: QuestionInputEditorProps) => {
	const isSurvey = useIsSurvey();
	const update = useQuestionSettingsUpdate(props);
	const { attrs } = props.node;
	const { min, max, step } = resolveNumericSettings("slider", {
		min: attrs.min ?? undefined,
		max: attrs.max ?? undefined,
		step: attrs.step ?? undefined,
	});
	const [draft, setDraft] = useState<number | null>(null);
	const commitBound = (key: "min" | "max", text: string) => {
		if (!text.trim()) return update({ [key]: null });
		const value = parseNumberInput(text);
		if (value !== null) update({ [key]: value });
	};
	const correct = isSurvey ? undefined : (draft ?? attrs.correctValue ?? undefined);
	const isOutOfRange = correct !== undefined && !numericValueSchema({ min, max, step }).safeParse(correct).success;
	const label = isOutOfRange
		? t("editor.question.numeric.correct-out-of-range")
		: correct === undefined
			? t(isSurvey ? "quiz.slider.not-selected" : "editor.question.numeric.drag-correct")
			: `${t("editor.question.numeric.correct")}: ${formatNumericValue(correct, attrs.unit ?? undefined)}`;

	return (
		<div className="flex flex-col gap-1.5">
			<span
				className={cn(
					"self-center text-sm",
					isOutOfRange ? "text-status-error" : correct === undefined ? "text-muted" : "text-status-success",
				)}
			>
				{label}
			</span>
			<div className="flex items-center gap-3">
				<InlineValueInput
					className="text-sm"
					invalid={min >= max}
					label={t("editor.question.numeric.min")}
					onCommit={(text) => commitBound("min", text)}
					placeholder={String(min)}
					value={attrs.min == null ? "" : String(attrs.min)}
				/>
				<Slider
					className="flex-1"
					disabled={isSurvey}
					max={max}
					min={min}
					onValueChange={([value]) => setDraft(value)}
					onValueCommit={([value]) => {
						setDraft(null);
						update({ correctValue: value });
					}}
					step={step}
					value={[correct ?? attrs.initial ?? min]}
				>
					<SliderTrack>
						<SliderRange />
					</SliderTrack>
					<SliderThumb aria-label={t("editor.question.numeric.correct")} />
				</Slider>
				<InlineValueInput
					className="text-sm"
					invalid={min >= max}
					label={t("editor.question.numeric.max")}
					onCommit={(text) => commitBound("max", text)}
					placeholder={String(max)}
					value={attrs.max == null ? "" : String(attrs.max)}
				/>
			</div>
		</div>
	);
};
