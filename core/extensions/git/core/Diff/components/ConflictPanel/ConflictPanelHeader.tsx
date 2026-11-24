import Date from "@components/Atoms/Date";
import { cn } from "@core-ui/utils/cn";
import { IconButton } from "@ui-kit/Button";
import { ToggleGroup, ToggleGroupItem } from "@ui-kit/ToggleGroup";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

export type ConflictVersionTone = "mine" | "incoming" | "both";

export interface ConflictVersion<V extends string = string> {
	value: V;
	label: string;
	tone: ConflictVersionTone;
	date?: string | null;
}

interface ConflictPanelHeaderProps<V extends string> {
	title: string;
	infoLabel: string;
	info: ReactNode;
	versionsLabel: string;
	versions: ConflictVersion<V>[];
	chosen: V | null;
	onChoose: (value: V) => void;
	/** The version under the pointer or focus, for a panel that shows what taking it would give. */
	onPreview?: (value: V | null) => void;
}

const swatchByTone: Record<ConflictVersionTone, string> = {
	both: "bg-secondary-fg",
	incoming: "bg-[var(--color-added-text)]",
	mine: "bg-[var(--color-removed-text)]",
};

const chosenByTone: Record<ConflictVersionTone, string> = {
	both: "data-[state=on]:bg-secondary-bg-hover",
	incoming: "data-[state=on]:bg-[var(--color-added-bg)]",
	mine: "data-[state=on]:bg-[var(--color-removed-bg)]",
};

export const ConflictSwatch = ({ tone }: { tone: ConflictVersionTone }) => (
	<span aria-hidden className={cn("size-2 shrink-0 rounded-full", swatchByTone[tone])} />
);

export const ConflictPanelHeader = <V extends string>({
	chosen,
	info,
	infoLabel,
	onChoose,
	onPreview,
	title,
	versions,
	versionsLabel,
}: ConflictPanelHeaderProps<V>) => (
	<header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
		<div className="flex min-w-0 grow basis-48 items-center gap-1.5">
			<h2 className="m-0 flex min-w-0 p-0 text-sm font-medium leading-5 text-primary-fg">
				<TextOverflowTooltip>{title}</TextOverflowTooltip>
			</h2>
			<Tooltip showOnTouch>
				<TooltipTrigger asChild>
					<IconButton
						aria-label={infoLabel}
						className="h-auto shrink-0 p-0 text-muted"
						icon="info"
						size="sm"
						type="button"
						variant="text"
					/>
				</TooltipTrigger>
				<TooltipContent className="max-w-sm" side="bottom">
					{info}
				</TooltipContent>
			</Tooltip>
		</div>
		<ToggleGroup
			aria-label={versionsLabel}
			className="ml-auto min-w-0 max-w-full shrink-0 gap-0 overflow-hidden rounded-md border border-secondary-border"
			onMouseLeave={() => onPreview?.(null)}
			onValueChange={(value: string) => {
				if (value) onChoose(value as V);
			}}
			type="single"
			value={chosen ?? ""}
			variant="ghost"
		>
			{versions.map((version) => (
				<ToggleGroupItem
					className={cn(
						"h-7 gap-1.5 rounded-none border-l border-secondary-border px-2.5 text-sm font-normal text-primary-fg first:border-l-0",
						version.tone === "incoming" ? "min-w-0" : "shrink-0",
						chosenByTone[version.tone],
					)}
					data-testid={`conflict-version-${version.tone}`}
					key={version.value}
					onBlur={() => onPreview?.(null)}
					onFocus={() => onPreview?.(version.value)}
					onMouseEnter={() => onPreview?.(version.value)}
					value={version.value}
				>
					<ConflictSwatch tone={version.tone} />
					<TextOverflowTooltip className="min-w-0">{version.label}</TextOverflowTooltip>
					{version.date && (
						<span className="shrink-0 text-xs text-muted">
							<Date date={version.date} />
						</span>
					)}
				</ToggleGroupItem>
			))}
		</ToggleGroup>
	</header>
);
