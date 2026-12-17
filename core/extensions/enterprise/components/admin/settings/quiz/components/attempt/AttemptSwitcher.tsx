import type { AttemptSibling } from "@ext/enterprise/components/admin/settings/quiz/analytics/attemptSiblings";
import t from "@ext/localization/locale/translate";
import { ToggleGroup, ToggleGroupItem } from "@ui-kit/ToggleGroup";

interface AttemptSwitcherProps {
	attempts: AttemptSibling[];
	value: number;
	onChange: (id: number) => void;
}

export const AttemptSwitcher = ({ attempts, value, onChange }: AttemptSwitcherProps) => (
	<ToggleGroup
		className="gap-0 rounded-lg border border-secondary-border shadow-soft-sm"
		onValueChange={(next) => next && onChange(Number(next))}
		type="single"
		value={String(value)}
		variant="default"
	>
		{attempts.map((item) => (
			<ToggleGroupItem
				className="rounded-none first:rounded-l-md last:rounded-r-md"
				key={item.id}
				value={String(item.id)}
			>
				{t("enterprise.admin.quiz.test-info.attempt", { n: item.no })}
			</ToggleGroupItem>
		))}
	</ToggleGroup>
);
