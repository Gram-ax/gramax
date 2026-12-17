import t from "@ext/localization/locale/translate";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { useQuizAttempt, useQuizAttemptState } from "@ext/quiz/attempts/QuizAttemptProvider";
import type { AttemptCardAction } from "@ext/quiz/logic/deriveAttemptCard";
import { Button } from "@ui-kit/Button";

interface QuizAttemptCardActionsProps {
	action: AttemptCardAction;
	onStart: () => Promise<void>;
}

const StartActions = ({ onStart }: { onStart: () => Promise<void> }) => {
	const session = useQuizAttempt();
	const disabled = useQuizAttemptState((state) => state.busy || state.syncing);
	const hasPrevious = useQuestionsStore((store) => !!store.previousResult);
	const hasAttempt = useQuizAttemptState((state) => !!state.attempt);
	return (
		<>
			<Button disabled={disabled} onClick={() => void onStart()} size="sm" startIcon="play">
				{t("quiz.attempt.start")}
			</Button>
			{hasPrevious && !hasAttempt && (
				<Button onClick={session.cancelRetake} size="sm" variant="ghost">
					{t("quiz.footer.cancel-retake")}
				</Button>
			)}
		</>
	);
};

const RetryButton = ({ onClick, ghost }: { onClick: () => void; ghost?: boolean }) => {
	const disabled = useQuizAttemptState((state) => state.busy || state.syncing);
	return (
		<Button
			disabled={!ghost && disabled}
			onClick={onClick}
			size="sm"
			startIcon={ghost ? undefined : "refresh-cw"}
			variant={ghost ? "ghost" : undefined}
		>
			{t("quiz.footer.retry")}
		</Button>
	);
};

export const QuizAttemptCardActions = ({ action, onStart }: QuizAttemptCardActionsProps) => {
	const session = useQuizAttempt();
	switch (action) {
		case "start":
			return <StartActions onStart={onStart} />;
		case "retry-submit":
			return <RetryButton onClick={() => void session.submit()} />;
		case "resync":
			return <RetryButton onClick={() => void session.resync()} />;
		case "retry-draft":
			return <RetryButton ghost onClick={session.retryDraft} />;
	}
};
