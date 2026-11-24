import { cn } from "@core-ui/utils/cn";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { useState } from "react";

export type ConflictPropertySide = "mine" | "incoming";

export interface ConflictPropertyRow {
	key: string;
	label: string;
	/** A catalog property's icon; the article's own fields have none. */
	icon: IconCode | null;
	/** What each side holds, as the reader reads it; `null` when that side has no value. */
	mine: string | null;
	incoming: string | null;
	decided?: ConflictPropertySide;
}

interface ConflictPropertyRowsProps {
	rows: ConflictPropertyRow[];
	/** A version the pointer rests on in the panel header, shown on every row. */
	preview: ConflictPropertySide | null;
	emptyLabel: string;
	pickLabel: string;
	onPick: (key: string, side: ConflictPropertySide) => void;
}

const toneBySide: Record<ConflictPropertySide, string> = {
	incoming: "bg-[var(--color-added-bg)] text-[var(--color-added-text)]",
	mine: "bg-[var(--color-removed-bg)] text-[var(--color-removed-text)]",
};

interface ChoiceProps {
	side: ConflictPropertySide;
	value: string | null;
	decided?: ConflictPropertySide;
	shown: ConflictPropertySide | null;
	emptyLabel: string;
	pickLabel: string;
	onPick: () => void;
	onPreview: (side: ConflictPropertySide | null) => void;
}

const Choice = ({ decided, emptyLabel, onPick, onPreview, pickLabel, shown, side, value }: ChoiceProps) => (
	<button
		aria-pressed={decided === side}
		className={cn(
			"flex h-6 min-w-0 max-w-full items-center rounded-md px-2 text-sm transition-[opacity,box-shadow] motion-reduce:transition-none focus-visible:shadow-focus focus-visible:outline-none",
			value === null ? "border border-dashed border-secondary-border text-muted" : toneBySide[side],
			value !== null && side === "mine" && shown !== side && "line-through",
			shown && shown !== side && "opacity-40",
			shown === side && "ring-1 ring-current",
		)}
		data-testid={`conflict-property-${side}`}
		onBlur={() => onPreview(null)}
		onClick={onPick}
		onFocus={() => onPreview(side)}
		onMouseEnter={() => onPreview(side)}
		onMouseLeave={() => onPreview(null)}
		title={pickLabel}
		type="button"
	>
		<TextOverflowTooltip>{value ?? emptyLabel}</TextOverflowTooltip>
	</button>
);

interface RowProps {
	row: ConflictPropertyRow;
	panelPreview: ConflictPropertySide | null;
	emptyLabel: string;
	pickLabel: string;
	onPick: (key: string, side: ConflictPropertySide) => void;
}

const Row = ({ emptyLabel, onPick, panelPreview, pickLabel, row }: RowProps) => {
	const [preview, setPreview] = useState<ConflictPropertySide | null>(null);
	const shown = preview ?? panelPreview ?? row.decided ?? null;

	return (
		// The answer reloads the article and re-renders the chips under a still pointer: no leave reaches them.
		<li className="flex min-w-0 items-start gap-3 px-3 py-2.5" onMouseLeave={() => setPreview(null)}>
			<span className="flex h-6 w-28 shrink-0 items-center gap-1.5 text-sm text-muted">
				{row.icon && <Icon className="shrink-0" icon={row.icon} size="sm" />}
				<TextOverflowTooltip>{row.label}</TextOverflowTooltip>
			</span>
			<span className="flex min-w-0 flex-col items-start gap-1.5">
				{(["mine", "incoming"] as const).map((side) => (
					<Choice
						decided={row.decided}
						emptyLabel={emptyLabel}
						key={side}
						onPick={() => {
							setPreview(null);
							onPick(row.key, side);
						}}
						onPreview={setPreview}
						pickLabel={pickLabel}
						shown={shown}
						side={side}
						value={row[side]}
					/>
				))}
			</span>
		</li>
	);
};

export const ConflictPropertyRows = ({ emptyLabel, onPick, pickLabel, preview, rows }: ConflictPropertyRowsProps) => (
	<ul className="flex flex-col divide-y divide-secondary-border">
		{rows.map((row) => (
			<Row
				emptyLabel={emptyLabel}
				key={row.key}
				onPick={onPick}
				panelPreview={preview}
				pickLabel={pickLabel}
				row={row}
			/>
		))}
	</ul>
);
