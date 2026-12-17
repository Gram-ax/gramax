import { cn } from "@core-ui/utils/cn";
import { useNumericAnswer } from "@ext/markdown/elements/answer/render/logic/useNumericAnswer";
import { ToggleGroup, ToggleGroupItem } from "@ui-kit/ToggleGroup";
import type { KeyboardEvent } from "react";
import { NumericCorrectNote } from "./NumberAnswerInput";

interface ScaleButtonsProps {
	label: string;
	values: number[];
	value?: number;
	correctValue?: number;
	isCorrected?: boolean;
	disabled?: boolean;
	onChange?: (value: number | undefined) => void;
}

export const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, index) => min + index);

const itemClassName = (value: number, props: ScaleButtonsProps) => {
	const selected = props.value === value;
	return cn(
		"h-9 min-w-9 flex-1 px-2 tabular-nums",
		selected && props.isCorrected === true && "border-status-success-secondary-border bg-status-success-bg",
		selected && props.isCorrected === false && "border-status-error-secondary-border bg-status-error-bg",
		!selected &&
			props.isCorrected === false &&
			props.correctValue === value &&
			"border-status-success-secondary-border bg-status-success-bg",
	);
};

export const ScaleButtons = (props: ScaleButtonsProps) => {
	const { label, values, value, disabled, onChange } = props;

	const step = (event: KeyboardEvent<HTMLDivElement>) => {
		const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
		if (!delta || !onChange) return;
		const index = values.indexOf(value ?? values[0] - delta);
		const next = values[Math.min(values.length - 1, Math.max(0, index + delta))];
		if (next !== undefined) onChange(next);
	};

	return (
		<ToggleGroup
			aria-label={label}
			className="flex w-full flex-wrap justify-start gap-1"
			disabled={disabled}
			onKeyDown={step}
			onValueChange={(next) => onChange?.(next === "" ? undefined : Number(next))}
			type="single"
			value={value === undefined ? "" : String(value)}
			variant="outline"
		>
			{values.map((item) => (
				<ToggleGroupItem className={itemClassName(item, props)} key={item} value={String(item)}>
					{item}
				</ToggleGroupItem>
			))}
		</ToggleGroup>
	);
};

export const ScaleLabels = ({ minLabel, maxLabel }: { minLabel?: string; maxLabel?: string }) =>
	minLabel || maxLabel ? (
		<div className="flex justify-between gap-4 text-sm text-muted">
			<span>{minLabel}</span>
			<span className="text-right">{maxLabel}</span>
		</div>
	) : null;

export const ScaleAnswerInput = ({ questionId, answerId }: { questionId: string; answerId: string }) => {
	const { title, value, settings, disabled, isCorrected, correctValue, minLabel, maxLabel, save } = useNumericAnswer(
		questionId,
		answerId,
	);

	return (
		<div className="flex flex-col gap-1.5">
			<ScaleButtons
				correctValue={correctValue}
				disabled={disabled}
				isCorrected={isCorrected}
				label={title}
				onChange={save}
				value={value}
				values={range(settings.min, settings.max)}
			/>
			<ScaleLabels maxLabel={maxLabel} minLabel={minLabel} />
			<NumericCorrectNote correctValue={correctValue} isCorrected={isCorrected} />
		</div>
	);
};
