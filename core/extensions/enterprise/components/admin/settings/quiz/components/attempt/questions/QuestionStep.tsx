import { cn } from "@core-ui/utils/cn";
import type { QuizStoredQuestion } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import t from "@ext/localization/locale/translate";
import type { ReactNode } from "react";

export type Tone = "ok" | "no" | "info" | "muted";

const TONE: Record<Tone, string> = {
	ok: "bg-status-success text-primary-bg",
	no: "bg-status-error text-primary-bg",
	info: "bg-status-info text-primary-bg",
	muted: "bg-secondary-bg text-muted",
};

export const Dot = ({ tone, children }: { tone: Tone; children: string | number }) => (
	<span
		className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium", TONE[tone])}
	>
		{children}
	</span>
);

interface QuestionStepProps {
	dot: ReactNode;
	question: QuizStoredQuestion;
	suffix?: string;
	muted?: boolean;
	children?: ReactNode;
}

export const QuestionStep = ({ dot, question, suffix, muted, children }: QuestionStepProps) => (
	<div className="flex gap-3">
		{dot}
		<div className="flex min-w-0 flex-1 flex-col gap-2">
			<div className={cn("flex flex-wrap items-baseline gap-x-2", muted && "text-muted")}>
				<span className="text-base font-medium">{question.title}</span>
				<span className="text-xs text-muted">
					{String(t(`enterprise.admin.quiz.dashboard.card.type.${question.type}`)).toLowerCase()}
					{suffix}
				</span>
			</div>
			{children}
		</div>
	</div>
);

export const StepNote = ({ children }: { children: ReactNode }) => (
	<span className="text-sm text-muted">{children}</span>
);
