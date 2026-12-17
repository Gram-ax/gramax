import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { useNumericAnswer } from "@ext/markdown/elements/answer/render/logic/useNumericAnswer";
import { formatNumericValue } from "@ext/quiz/logic/numericAnswer";
import { Slider, SliderRange, SliderThumb, SliderTrack } from "@ui-kit/Slider";
import { NumericCorrectNote } from "./NumberAnswerInput";

const THUMB_SIZE_PX = 16;

const thumbCenter = (value: number, min: number, max: number) => {
	const percent = ((value - min) / (max - min)) * 100;
	return `calc(${percent}% + ${THUMB_SIZE_PX / 2 - (percent * THUMB_SIZE_PX) / 100}px)`;
};

interface AnswerInputProps {
	questionId: string;
	answerId: string;
}

export const SliderAnswerInput = ({ questionId, answerId }: AnswerInputProps) => {
	const { title, value, settings, disabled, isCorrected, correctValue, save } = useNumericAnswer(
		questionId,
		answerId,
	);
	const { min, max, step, unit } = settings;
	const label = value === undefined ? t("quiz.slider.not-selected") : formatNumericValue(value, unit);

	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center gap-3 pt-8">
				<span className="text-sm text-muted">{formatNumericValue(min)}</span>
				<div className="relative flex-1">
					<Slider
						className={cn(value === undefined && "opacity-60")}
						disabled={disabled}
						max={max}
						min={min}
						onValueChange={([next]) => save(next)}
						onValueCommit={([next]) => save(next)}
						step={step}
						value={[value ?? min]}
					>
						<SliderTrack>
							<SliderRange />
						</SliderTrack>
						<SliderThumb aria-label={title} aria-valuetext={label} className="z-10">
							{value !== undefined && (
								<span
									aria-hidden
									className={cn(
										"pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-inverse-primary-bg px-1.5 py-0.5 text-xs font-medium tabular-nums text-inverse-primary-fg",
										isCorrected === true && "bg-status-success",
										isCorrected === false && "bg-status-error",
									)}
								>
									{label}
								</span>
							)}
						</SliderThumb>
					</Slider>
					{isCorrected === false && correctValue !== undefined && max > min && (
						<span
							aria-hidden
							className="pointer-events-none absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-status-success"
							style={{ left: thumbCenter(correctValue, min, max) }}
						/>
					)}
				</div>
				<span className="text-sm text-muted">{formatNumericValue(max)}</span>
			</div>
			<NumericCorrectNote correctValue={correctValue} isCorrected={isCorrected} unit={unit} />
		</div>
	);
};
