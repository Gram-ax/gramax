import t from "@ext/localization/locale/translate";
import { Progress } from "@ui-kit/Progress";

interface SeatsUsageProps {
	occupied: number;
	total: number;
}

export const SeatsUsage = ({ occupied, total }: SeatsUsageProps) => (
	<div className="flex max-w-80 flex-col gap-2">
		<Progress size="sm" value={Math.min((occupied / Math.max(total, 1)) * 100, 100)} />
		<span className="text-muted-foreground text-xs">
			{t("enterprise-cloud.org-settings.billing.tariff.seats-occupied")
				.replace("{occupied}", String(occupied))
				.replace("{total}", String(total))}
		</span>
	</div>
);
