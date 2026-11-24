import { cn } from "@core-ui/utils/cn";
import { InputGroup, InputGroupButton, InputGroupInput } from "@ui-kit/Input";
import type { ChangeEvent } from "react";

export interface NumberStepperProps {
	value: number;
	min: number;
	onChange: (value: number) => void;
	disabled?: boolean;
	name?: string;
	className?: string;
	onBlur?: () => void;
	"aria-label"?: string;
}

export const NumberStepper = ({
	value,
	min,
	onChange,
	disabled,
	name,
	className,
	onBlur,
	"aria-label": ariaLabel,
}: NumberStepperProps) => {
	const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
		if (event.target.value === "") return;
		const next = Number(event.target.value);
		if (!Number.isFinite(next)) return;
		onChange(Math.max(min, Math.trunc(next)));
	};

	return (
		<InputGroup className={cn("w-[148px] max-w-full", className)}>
			<InputGroupButton
				disabled={disabled || value <= min}
				icon="minus"
				onClick={() => onChange(value - 1)}
				type="button"
			/>
			<InputGroupInput
				aria-label={ariaLabel}
				className="min-w-0 text-center font-semibold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
				disabled={disabled}
				min={min}
				name={name}
				onBlur={onBlur}
				onChange={onInputChange}
				step={1}
				type="number"
				value={value}
			/>
			<InputGroupButton disabled={disabled} icon="plus" onClick={() => onChange(value + 1)} type="button" />
		</InputGroup>
	);
};
