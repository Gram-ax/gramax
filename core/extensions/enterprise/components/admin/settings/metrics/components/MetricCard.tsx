import { type ReactNode, useId } from "react";

interface MetricCardProps {
	accentColor: string;
	label: ReactNode;
	value: ReactNode;
}

export const MetricCard = ({ accentColor, label, value }: MetricCardProps) => {
	const labelId = useId();
	return (
		<fieldset
			aria-labelledby={labelId}
			className="m-0 inline-flex h-7 min-w-0 items-center gap-1.5 rounded-md border px-2 py-0 text-xs font-normal"
			style={{
				borderColor: `color-mix(in srgb, ${accentColor} 70%, transparent)`,
				backgroundColor: `color-mix(in srgb, ${accentColor} 12%, transparent)`,
			}}
		>
			<span aria-hidden className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: accentColor }} />
			<span id={labelId}>{label}</span>
			<span className="font-semibold tabular-nums">{value}</span>
		</fieldset>
	);
};
