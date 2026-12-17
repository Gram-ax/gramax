import { cn } from "@core-ui/utils/cn";
import type { QuizStoredQuestion } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import t from "@ext/localization/locale/translate";
import type { QuestionResult } from "@ext/markdown/elements/question/types";
import { Icon, type IconCode } from "@ui-kit/Icon";
import type { ReactNode } from "react";

export interface BodyProps {
	question: QuizStoredQuestion;
	values: Record<string, unknown>;
	result?: QuestionResult;
}

export const Field = ({ children, icon }: { children: ReactNode; icon?: IconCode }) => (
	<div className="flex min-w-0 flex-wrap items-center gap-2 rounded-md border border-secondary-border px-3 py-2 text-sm">
		{icon && <Icon className="shrink-0 text-muted" icon={icon} size="sm" />}
		{children}
	</div>
);

export const verdictClass = (isCorrect: boolean | null | undefined) =>
	cn(isCorrect === true && "text-status-success", isCorrect === false && "text-status-error");

export const CorrectNote = ({ show, children }: { show: boolean; children: string | null }) =>
	show && children ? (
		<span className="text-sm text-status-success">
			{t("quiz.select.correct")}: {children}
		</span>
	) : null;
