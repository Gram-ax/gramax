import { cn } from "@core-ui/utils/cn";
import { type QuizFact, QuizFacts } from "@ext/quiz/components/QuizFacts";
import { QuizIconTile, type QuizTone } from "@ext/quiz/components/QuizIconTile";
import { QUIZ_ATTEMPT_CARD_ID } from "@ext/quiz/logic/quizReaderTargets";
import { Card } from "@ui-kit/Card";
import type { IconCode } from "@ui-kit/Icon";
import { Progress } from "@ui-kit/Progress";
import { Skeleton } from "@ui-kit/Skeleton";
import { forwardRef, type ReactNode } from "react";

export interface QuizAttemptCardViewProps {
	label: string;
	icon: IconCode;
	title?: string;
	subtitle?: QuizFact[];
	tone?: QuizTone;
	timer?: { progress: number; warning: boolean };
	error?: boolean;
	actions?: ReactNode;
	loading?: boolean;
}

const surfaceTone: Record<QuizTone, string | undefined> = {
	neutral: undefined,
	success: "border-status-success-secondary-border bg-status-success-bg shadow-none",
	warning: "border-status-warning-secondary-border bg-status-warning-bg shadow-none",
	error: "border-status-error-secondary-border bg-status-error-bg shadow-none",
};

const LoadingLines = () => (
	<div aria-hidden className="flex flex-1 flex-col gap-1.5">
		<Skeleton className="h-4 w-48" />
		<Skeleton className="h-3 w-64" />
	</div>
);

export const QuizAttemptCardView = forwardRef<HTMLDivElement, QuizAttemptCardViewProps>(
	({ label, icon, title, subtitle, tone = "neutral", timer, error, actions, loading }, ref) => (
		<Card
			aria-busy={loading}
			aria-label={label}
			className={cn(
				"relative my-4 flex-row flex-wrap items-center gap-x-3 gap-y-2 overflow-hidden px-4 py-3 outline-none focus-visible:shadow-focus",
				surfaceTone[tone],
			)}
			data-testid={QUIZ_ATTEMPT_CARD_ID}
			id={QUIZ_ATTEMPT_CARD_ID}
			ref={ref}
			role="region"
			tabIndex={-1}
		>
			<QuizIconTile icon={icon} tone={tone === "neutral" && timer?.warning ? "warning" : tone} />
			{loading ? (
				<LoadingLines />
			) : (
				<div className="flex min-w-48 flex-1 flex-col">
					{title && <span className="text-sm font-medium tabular-nums text-primary-fg">{title}</span>}
					{subtitle && <QuizFacts className={error ? "text-status-error" : "text-muted"} items={subtitle} />}
				</div>
			)}
			{actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
			{timer && (
				<Progress
					aria-hidden
					className="absolute inset-x-0 bottom-0 h-0.5 rounded-none"
					indicatorClassName={timer.warning ? "bg-status-warning" : undefined}
					value={timer.progress * 100}
				/>
			)}
		</Card>
	),
);
