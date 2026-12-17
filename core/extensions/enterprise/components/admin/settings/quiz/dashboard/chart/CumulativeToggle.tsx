import t from "@ext/localization/locale/translate";
import { ToggleGroup, ToggleGroupItem } from "@ui-kit/ToggleGroup";

interface CumulativeToggleProps {
	cumulative: boolean;
	onChange: (cumulative: boolean) => void;
}

export const CumulativeToggle = ({ cumulative, onChange }: CumulativeToggleProps) => (
	<ToggleGroup
		className="gap-0 rounded-lg border border-secondary-border shadow-soft-sm"
		onValueChange={(value) => value && onChange(value === "cumulative")}
		type="single"
		value={cumulative ? "cumulative" : "daily"}
		variant="default"
	>
		<ToggleGroupItem className="rounded-none rounded-l-md" value="cumulative">
			{t("enterprise.admin.quiz.dashboard.chart.cumulative")}
		</ToggleGroupItem>
		<ToggleGroupItem className="rounded-none rounded-r-md" value="daily">
			{t("enterprise.admin.quiz.dashboard.chart.daily")}
		</ToggleGroupItem>
	</ToggleGroup>
);
