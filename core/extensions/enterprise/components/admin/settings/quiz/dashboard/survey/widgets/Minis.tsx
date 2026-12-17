type MiniItem = { label: string; value: string };

export const Minis = ({ items }: { items: MiniItem[] }) => (
	<div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
		{items.map((item) => (
			<div className="rounded-lg border border-secondary-border px-3 py-2" key={item.label}>
				<span className="block text-xs text-muted">{item.label}</span>
				<b className="text-base font-semibold tabular-nums">{item.value}</b>
			</div>
		))}
	</div>
);
