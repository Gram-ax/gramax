import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Card } from "@ui-kit/Card";
import { Icon } from "@ui-kit/Icon";

interface QuizAttemptPlaceholderProps {
	number: number;
	questionId: string;
}

const OPTION_WIDTHS = ["w-2/5", "w-1/2", "w-1/3"];

export const QuizAttemptPlaceholder = ({ number, questionId }: QuizAttemptPlaceholderProps) => (
	<div
		aria-hidden="true"
		className="pointer-events-none relative my-4 select-none"
		data-question-id={questionId}
		data-quiz-placeholder
	>
		<Card className="flex-row items-start gap-4 bg-secondary-bg p-4 blur-sm">
			<span className="grid size-8 shrink-0 place-items-center rounded-full border border-primary-border bg-secondary-bg-hover text-sm text-muted">
				{number}
			</span>
			<div className="flex min-w-0 flex-1 flex-col gap-2.5 pt-1.5">
				<span className="h-3 w-3/5 rounded-md bg-secondary-border" />
				{OPTION_WIDTHS.map((width) => (
					<div
						className="flex h-8 items-center gap-2 rounded-lg border border-secondary-border bg-primary-bg px-3"
						key={width}
					>
						<span className="size-3.5 shrink-0 rounded-full border border-primary-border" />
						<span className={cn("h-2 rounded-md bg-secondary-border", width)} />
					</div>
				))}
			</div>
		</Card>
		<div className="absolute inset-0 grid place-items-center">
			<span className="inline-flex items-center gap-1.5 rounded-full border border-secondary-border bg-primary-bg px-3 py-1 text-xs font-medium text-primary-fg shadow-soft-sm">
				<Icon className="size-3.5" icon="lock-keyhole" />
				{t("quiz.info.question")} {number}
			</span>
		</div>
	</div>
);
