import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { useNumericAnswer } from "@ext/markdown/elements/answer/render/logic/useNumericAnswer";
import { getRatingIcon, type RatingIcon } from "@ext/markdown/elements/question/logic/ratingIcons";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { type KeyboardEvent, useState } from "react";
import { ScaleLabels } from "./ScaleAnswerInput";

interface RatingIconsProps {
	label: string;
	max: number;
	step?: number;
	icon?: string;
	value?: number;
	disabled?: boolean;
	onChange?: (value: number | undefined) => void;
}

const pointedValue = (event: { currentTarget: HTMLElement; clientX: number }, item: number, step: number) => {
	if (step !== 0.5) return item;
	const { left, width } = event.currentTarget.getBoundingClientRect();
	return event.clientX - left < width / 2 ? item - 0.5 : item;
};

const IconFill = ({ icon, fill }: { icon: RatingIcon; fill: number }) => (
	<span className="relative inline-flex size-6">
		<Icon className="size-6 text-muted" icon={icon.code as IconCode} />
		{fill > 0 && (
			<span className="absolute inset-0 overflow-hidden text-primary-accent" style={{ width: `${fill * 100}%` }}>
				<Icon className="size-6 fill-current" icon={icon.code as IconCode} />
			</span>
		)}
	</span>
);

export const RatingIcons = ({ label, max, step = 1, icon, value, disabled, onChange }: RatingIconsProps) => {
	const [hovered, setHovered] = useState<number | null>(null);
	const shown = hovered ?? value ?? 0;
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
					className={cn("p-0.5 transition-colors", disabled && "cursor-default")}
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
					<IconFill fill={Math.max(0, Math.min(1, shown - item + 1))} icon={preset} />
				</button>
			))}
		</div>
	);
};

export const RatingAnswerInput = ({ questionId, answerId }: { questionId: string; answerId: string }) => {
	const { title, value, settings, icon, minLabel, maxLabel, disabled, save } = useNumericAnswer(questionId, answerId);
	return (
		<div className="flex w-fit max-w-full flex-col gap-1">
			<RatingIcons
				disabled={disabled}
				icon={icon}
				label={title}
				max={settings.max}
				onChange={save}
				step={settings.step}
				value={value}
			/>
			<ScaleLabels maxLabel={maxLabel} minLabel={minLabel} />
		</div>
	);
};
