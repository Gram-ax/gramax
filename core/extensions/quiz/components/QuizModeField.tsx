import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import type { QuizMode } from "@ext/quiz/models/types";
import { FormField } from "@ui-kit/Form";
import { Icon } from "@ui-kit/Icon";
import { RadioGroup, RadioGroupItem } from "@ui-kit/RadioGroup";

const MODE_ICONS: Record<QuizMode, string> = { test: "list-checks", survey: "clipboard-list" };
const MODES = Object.keys(MODE_ICONS) as QuizMode[];

const QuizModeCard = ({ mode, selected }: { mode: QuizMode; selected: boolean }) => (
	<label
		className={cn(
			"flex cursor-pointer flex-col gap-1 rounded-lg border p-3 transition-colors",
			selected ? "border-primary-border bg-secondary-bg" : "border-secondary-border hover:bg-secondary-bg-hover",
		)}
		htmlFor={`quiz-mode-${mode}`}
	>
		<span className="flex items-center gap-2 text-sm font-medium text-primary-fg">
			<Icon className="size-4 shrink-0" icon={MODE_ICONS[mode]} />
			{t(`quiz.settings.mode.${mode}`)}
			<RadioGroupItem className="ml-auto" id={`quiz-mode-${mode}`} value={mode} />
		</span>
		<span className="text-xs text-muted">{t(`quiz.settings.mode.${mode}-description`)}</span>
	</label>
);

export const QuizModeField = () => (
	<FormField
		control={({ field }) => {
			const value: QuizMode = field.value ?? "test";
			return (
				<RadioGroup className="grid grid-cols-2 gap-2" onValueChange={field.onChange} value={value}>
					{MODES.map((mode) => (
						<QuizModeCard key={mode} mode={mode} selected={mode === value} />
					))}
				</RadioGroup>
			);
		}}
		layout="vertical"
		name="quiz.mode"
		title={t("quiz.settings.mode.title")}
	/>
);
