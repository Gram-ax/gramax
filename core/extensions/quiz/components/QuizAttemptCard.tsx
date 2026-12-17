import { useQuizAttemptClock } from "@ext/quiz/attempts/QuizAttemptProvider";
import { useQuizAttemptCard } from "@ext/quiz/hooks/useQuizAttemptCard";
import { formatQuizRemainingTime } from "@ext/quiz/logic/formatQuizRemainingTime";
import { AnimatePresence, motion } from "motion/react";
import { QuizAttemptCardActions } from "./QuizAttemptCardActions";
import { QuizAttemptCardView } from "./QuizAttemptCardView";

const useCardTimer = (enabled: boolean) => {
	const remainingSeconds = useQuizAttemptClock((state) => state.remainingSeconds);
	const progress = useQuizAttemptClock((state) => state.progress);
	const warning = useQuizAttemptClock((state) => state.lastMinute);
	return enabled ? { time: formatQuizRemainingTime(remainingSeconds), progress, warning } : null;
};

export const QuizAttemptCard = () => {
	const card = useQuizAttemptCard();
	const timer = useCardTimer(!!card?.hasAttempt);
	const view = card?.view;
	return (
		<>
			<AnimatePresence initial={false}>
				{card && view && (
					<motion.div
						animate={{ opacity: 1, height: "auto" }}
						className="-mx-1 px-1"
						exit={{ opacity: 0, height: 0 }}
						initial={{ opacity: 0, height: 0 }}
						key="quiz-attempt-card"
						style={{ overflow: "hidden" }}
						transition={{ duration: 0.2, ease: "easeOut" }}
					>
						<QuizAttemptCardView
							actions={
								view.action && <QuizAttemptCardActions action={view.action} onStart={card.start} />
							}
							error={view.error}
							icon={view.icon}
							label={view.label}
							loading={card.loading}
							ref={card.card}
							subtitle={view.subtitle}
							timer={timer && { progress: timer.progress, warning: timer.warning }}
							title={timer && view.timedTitle ? view.timedTitle(timer.time) : view.title}
							tone={view.tone}
						/>
					</motion.div>
				)}
			</AnimatePresence>
			<div aria-live="polite" className="sr-only" role="status">
				{card?.announcement}
			</div>
		</>
	);
};
