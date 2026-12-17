interface StatProps {
	label: string;
	value: string;
}

export const Stat = ({ label, value }: StatProps) => (
	<div className="flex items-baseline gap-1">
		<span className="text-sm text-muted">{label}</span>
		<span className="text-sm font-medium tabular-nums">{value}</span>
	</div>
);
