import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";
import { Switch } from "@ui-kit/Switch";
import { DisabledReason } from "@ui-kit/Tooltip";

interface YearlyPeriodSwitchProps {
	checked: boolean;
	discountPercent: number | null;
	onCheckedChange: (checked: boolean) => void;
	disabled?: boolean;
	disabledReason?: string;
}

export const YearlyPeriodSwitch = ({
	checked,
	discountPercent,
	onCheckedChange,
	disabled,
	disabledReason,
}: YearlyPeriodSwitchProps) => {
	const label = t("enterprise-cloud.org-settings.billing.tariff.yearly");

	return (
		<div className="flex shrink-0 items-center gap-2 text-muted-foreground text-sm">
			{label}
			{discountPercent !== null && discountPercent > 0 && <Badge>−{discountPercent}%</Badge>}
			<DisabledReason disabled={Boolean(disabledReason)} reason={disabledReason}>
				<Switch
					aria-label={label}
					checked={checked}
					disabled={disabled}
					onCheckedChange={onCheckedChange}
					size="sm"
				/>
			</DisabledReason>
		</div>
	);
};
