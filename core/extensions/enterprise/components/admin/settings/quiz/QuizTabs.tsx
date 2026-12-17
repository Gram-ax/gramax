import t from "@ext/localization/locale/translate";
import { Divider } from "@ui-kit/Divider";
import { ToggleGroup, ToggleGroupItem } from "@ui-kit/ToggleGroup";
import type { QuizTab } from "./useQuizView";

interface QuizTabsProps {
	value: QuizTab;
	onChange: (tab: QuizTab) => void;
}

export const QuizTabs = ({ value, onChange }: QuizTabsProps) => (
	<ToggleGroup
		className="h-9 w-fit shrink-0 gap-0 rounded-lg border border-secondary-border shadow-soft-sm"
		onValueChange={(next) => next && onChange(next as QuizTab)}
		type="single"
		value={value}
		variant="default"
	>
		<ToggleGroupItem className="h-full whitespace-nowrap rounded-none rounded-l-md" value="forms">
			{t("enterprise.admin.quiz.tabs.forms")}
		</ToggleGroupItem>
		<Divider className="h-full" orientation="vertical" />
		<ToggleGroupItem className="h-full whitespace-nowrap rounded-none rounded-r-md" value="answers">
			{t("enterprise.admin.quiz.tabs.answers")}
		</ToggleGroupItem>
	</ToggleGroup>
);
