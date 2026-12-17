import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { useNumericAnswer } from "@ext/markdown/elements/answer/render/logic/useNumericAnswer";
import { getRatingIcon, type RatingIcon } from "@ext/markdown/elements/question/logic/ratingIcons";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { type KeyboardEvent, useState } from "react";
import { NumericCorrectNote } from "./NumberAnswerInput";
import { ScaleLabels } from "./ScaleAnswerInput";

/** Steps of the kit's icon scale (`md` 16px, `lg` 20px, `xl` 24px) that the stars come in. */
type RatingIconSize = "md" | "lg" | "xl";

interface RatingIconsProps {
	label: string;
	size?: RatingIconSize;
	max: number;
	step?: number;
	icon?: string;
	value?: number;
	correctValue?: number;
	isCorrected?: boolean;
	disabled?: boolean;
	onChange?: (value: number | undefined) => void;
}

const pointedValue = (event: { currentTarget: HTMLElement; clientX: number }, item: number, step: number) => {
	if (step !== 0.5) return item;
	const { left, width } = event.currentTarget.getBoundingClientRect();
	return event.clientX - left < width / 2 ? item - 0.5 : item;
};

interface IconFillProps {
	icon: RatingIcon;
	fill: number;
	size: RatingIconSize;
	preview: boolean;
	correct: boolean;
	isCorrected?: boolean;
}

const fillColor = (preview: boolean, isCorrected?: boolean) => {
	if (isCorrected === true) return "text-status-success";
	if (isCorrected === false) return "text-status-error";
	return preview ? "text-muted" : "text-primary-accent";
};

const IconFill = ({ icon, fill, size, preview, correct, isCorrected }: IconFillProps) => (
	<span className="relative inline-flex">
		<Icon className={correct ? "text-status-success" : "text-muted"} icon={icon.code as IconCode} size={size} />
		{fill > 0 && (
			<span
				className={cn("absolute inset-0 overflow-hidden", fillColor(preview, isCorrected))}
				style={{ width: `${fill * 100}%` }}
			>
				<Icon className="fill-current" icon={icon.code as IconCode} size={size} />
			</span>
		)}
	</span>
);

export const RatingIcons = ({
	label,
	size = "xl",
	max,
	step = 1,
	icon,
	value,
	correctValue,
	isCorrected,
	disabled,
	onChange,
}: RatingIconsProps) => {
	const [hovered, setHovered] = useState<number | null>(null);
	const shown = hovered ?? value ?? 0;
	// The mark under the pointer is a preview until it is chosen: it stays grey, the chosen mark is dark.
	const preview = hovered !== null && hovered !== value;
	const preset = getRatingIcon(icon);

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const delta = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
		if (!delta || !onChange) return;
		event.preventDefault();
		onChange(Math.min(max, Math.max(step, (value ?? 0) + delta)));
	};

	return (
		<div
			aria-label={label}
			aria-valuemax={max}
			aria-valuemin={step}
			aria-valuenow={value}
			aria-valuetext={value ? t("quiz.rating.value", { value: String(value), max: String(max) }) : undefined}
			className="flex flex-wrap gap-1"
			onKeyDown={onKeyDown}
			onPointerLeave={() => setHovered(null)}
			role="slider"
			tabIndex={disabled ? -1 : 0}
		>
			{Array.from({ length: max }, (_, index) => index + 1).map((item) => (
				<button
					aria-hidden
					// A flex box, not a line of text: around inline content the button takes the line height of the
					// article and the star sits above the middle of the row.
					className={cn("flex p-0.5 transition-colors", disabled && "cursor-default")}
					disabled={disabled}
					key={item}
					onClick={(event) => {
						const next = pointedValue(event, item, step);
						onChange?.(next === value ? undefined : next);
					}}
					onPointerMove={(event) => !disabled && setHovered(pointedValue(event, item, step))}
					tabIndex={-1}
					type="button"
				>
					<IconFill
						correct={isCorrected === false && correctValue !== undefined && item <= Math.ceil(correctValue)}
						fill={Math.max(0, Math.min(1, shown - item + 1))}
						icon={preset}
						isCorrected={isCorrected}
						preview={preview}
						size={size}
					/>
				</button>
			))}
		</div>
	);
};

export const RatingAnswerInput = ({ questionId, answerId }: { questionId: string; answerId: string }) => {
	const { title, value, settings, icon, minLabel, maxLabel, disabled, isCorrected, correctValue, save } =
		useNumericAnswer(questionId, answerId);
	return (
		<div className="flex w-fit max-w-full flex-col gap-1">
			<RatingIcons
				correctValue={correctValue}
				disabled={disabled}
				icon={icon}
				isCorrected={isCorrected}
				label={title}
				max={settings.max}
				onChange={save}
				step={settings.step}
				value={value}
			/>
			<ScaleLabels maxLabel={maxLabel} minLabel={minLabel} />
			<NumericCorrectNote correctValue={correctValue} isCorrected={isCorrected} />
		</div>
	);
};
