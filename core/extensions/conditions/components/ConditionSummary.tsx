import { cn } from "@core-ui/utils/cn";
import { ConditionPopover, type ConditionPopoverProps } from "@ext/conditions/components/ConditionPopover";
import { resolveCondition } from "@ext/conditions/logic/resolveCondition";
import type { ConditionGroup } from "@ext/conditions/logic/types";
import t from "@ext/localization/locale/translate";
import { Alert, AlertButton, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

export type ConditionSummaryTone = "block" | "inline";

export interface ConditionSummaryProps extends ConditionPopoverProps {
	lead: string;
	tone: ConditionSummaryTone;
	/** Shows the answers the condition refers to; without it the text is plain. */
	onReveal?: () => void;
}

export const formatConditionGroups = (groups: ConditionGroup[]) => {
	const or = ` ${t("conditions.or")} `;
	return groups
		.map((group) => `«${group.source.title}» — ${group.options.map((option) => `«${option.title}»`).join(or)}`)
		.join(or);
};

const SummaryText = ({ text, onReveal, className }: { text: string; onReveal?: () => void; className?: string }) =>
	onReveal ? (
		<Button
			aria-label={`${t("conditions.show-source")}: ${text}`}
			className={cn(
				"h-auto min-h-0 min-w-0 flex-1 justify-start p-0 text-left text-[length:inherit] font-[inherit] leading-[inherit] text-inherit hover:text-inherit hover:underline",
				className,
			)}
			onClick={onReveal}
			size="sm"
			variant="text"
		>
			<TextOverflowTooltip className="block min-w-0">{text}</TextOverflowTooltip>
		</Button>
	) : (
		<TextOverflowTooltip className={cn("block min-w-0 flex-1", className)}>{text}</TextOverflowTooltip>
	);

interface SummaryPartsProps extends ConditionPopoverProps {
	text: string;
	actionText: string;
	onReveal?: () => void;
}

interface ConditionAlertProps extends SummaryPartsProps {
	status: "info" | "error";
	icon: string;
}

const ConditionAlert = ({ status, icon, text, actionText, onReveal, ...popover }: ConditionAlertProps) => (
	<Alert className="min-w-0 rounded-lg px-3 py-2" contentEditable={false} focus="low" status={status}>
		<AlertIcon className="mr-2" icon={icon} />
		{/* the default h5 picks up article heading styles inside the editor */}
		<AlertTitle asChild className="min-w-0">
			<div className="flex min-w-0">
				<SummaryText onReveal={onReveal} text={text} />
			</div>
		</AlertTitle>
		<ConditionPopover {...popover} align="end">
			<AlertButton status={status}>{actionText}</AlertButton>
		</ConditionPopover>
	</Alert>
);

const InlineConditionSummary = ({
	text,
	actionText,
	broken,
	onReveal,
	...popover
}: SummaryPartsProps & { broken: boolean }) => (
	<div
		className={cn("flex min-h-6 min-w-0 items-center gap-2 text-xs", broken ? "text-status-error" : "text-muted")}
		contentEditable={false}
	>
		<Icon className="shrink-0" icon={broken ? "triangle-alert" : "corner-down-right"} />
		<SummaryText onReveal={onReveal} text={text} />
		<ConditionPopover {...popover} align="end">
			<Button
				className={cn(
					"h-6 shrink-0 px-1 text-xs",
					broken ? "text-status-error" : "text-muted hover:text-primary-fg",
				)}
				size="xs"
				variant="text"
			>
				{actionText}
			</Button>
		</ConditionPopover>
	</div>
);

export const ConditionSummary = ({ lead, tone, onReveal, ...popover }: ConditionSummaryProps) => {
	if (!popover.value?.length) return null;
	const resolved = resolveCondition(popover.sources, popover.value);
	const broken = resolved.broken === true;
	const text =
		resolved.broken === true ? t("conditions.broken") : `${lead} ${formatConditionGroups(resolved.groups)}`;
	const actionText = t(broken ? "conditions.fix" : "conditions.edit");
	const reveal = broken ? undefined : onReveal;

	if (tone === "inline")
		return (
			<InlineConditionSummary
				{...popover}
				actionText={actionText}
				broken={broken}
				onReveal={reveal}
				text={text}
			/>
		);

	return (
		<ConditionAlert
			{...popover}
			actionText={actionText}
			icon={broken ? "triangle-alert" : "eye"}
			onReveal={reveal}
			status={broken ? "error" : "info"}
			text={text}
		/>
	);
};
