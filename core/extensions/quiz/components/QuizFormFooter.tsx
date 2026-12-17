import Date from "@components/Atoms/Date";
import { pluralForm } from "@ext/conditions/logic/formatLinksCount";
import t from "@ext/localization/locale/translate";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { useQuizAttempt, useQuizAttemptState } from "@ext/quiz/attempts/QuizAttemptProvider";
import { type QuizFooterState, useQuizFooterState } from "@ext/quiz/hooks/useQuizFooterState";
import { useQuizOutcome } from "@ext/quiz/hooks/useQuizOutcome";
import { useQuizSubmit } from "@ext/quiz/hooks/useQuizSubmit";
import { QUIZ_RESULT_ID } from "@ext/quiz/logic/quizReaderTargets";
import { Button, LoadingButtonTemplate } from "@ui-kit/Button";
import { Loader } from "@ui-kit/Loader";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { tv } from "tailwind-variants";
import { QuizFacts } from "./QuizFacts";
import { QuizFooterTransition } from "./QuizFooterTransition";
import { QuizIconTile, type QuizTone } from "./QuizIconTile";
import { QuizRetakeButton } from "./QuizRetakeButton";
import { QuizSubmitButton } from "./QuizSubmitButton";

const cardStyles = tv({
	base: "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3 py-2.5",
	variants: {
		tone: {
			neutral: "border-secondary-border bg-secondary-bg",
			success: "border-status-success-secondary-border bg-status-success-bg",
			warning: "border-status-warning-secondary-border bg-status-warning-bg",
			error: "border-status-error-secondary-border bg-status-error-bg",
		},
	},
});

interface FooterCardProps {
	tone: QuizTone;
	visual: ReactNode;
	title: ReactNode;
	description?: ReactNode;
	actions?: ReactNode;
}

const FooterCard = ({ tone, visual, title, description, actions }: FooterCardProps) => (
	<div className={cardStyles({ tone })}>
		<div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
			{visual}
			<div className="flex min-w-0 flex-col">
				<span className="text-sm font-medium text-primary-fg">{title}</span>
				{description && <span className="text-xs text-muted">{description}</span>}
			</div>
		</div>
		{actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
	</div>
);

const CancelRetakeButton = () => {
	const session = useQuizAttempt();
	const hasAttempt = useQuizAttemptState((state) => !!state.attempt);
	const canCancel = useQuestionsStore((store) => !!store.previousResult);
	const cancelRetake = canCancel && !hasAttempt ? session.cancelRetake : null;

	return (
		<AnimatePresence initial={false}>
			{cancelRetake && (
				<motion.div
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
					initial={{ opacity: 0 }}
					key="cancel-retake"
					transition={{ duration: 0.15, ease: "easeOut" }}
				>
					<Button onClick={cancelRetake} size="sm" variant="ghost">
						{t("quiz.footer.cancel-retake")}
					</Button>
				</motion.div>
			)}
		</AnimatePresence>
	);
};

const AnsweringCard = () => {
	const { unanswered, invalid } = useQuizSubmit();
	const actions = (
		<>
			<CancelRetakeButton />
			<QuizSubmitButton />
		</>
	);

	if (invalid.length)
		return (
			<FooterCard
				actions={actions}
				description={t("quiz.footer.invalid.description")}
				title={t("quiz.footer.invalid.title")}
				tone="neutral"
				visual={<QuizIconTile icon="triangle-alert" tone="neutral" />}
			/>
		);

	if (unanswered.length)
		return (
			<FooterCard
				actions={actions}
				description={t(`quiz.footer.unanswered.${pluralForm(unanswered.length)}`, { count: unanswered.length })}
				title={t("quiz.footer.unanswered.title")}
				tone="neutral"
				visual={<QuizIconTile icon="list-todo" tone="neutral" />}
			/>
		);

	return (
		<FooterCard
			actions={actions}
			description={t("quiz.footer.ready.description")}
			title={t("quiz.footer.ready.title")}
			tone="neutral"
			visual={<QuizIconTile icon="check-check" tone="neutral" />}
		/>
	);
};

const SendingCard = () => (
	<FooterCard
		actions={<LoadingButtonTemplate disabled size="sm" text={t("quiz.footer.sending-button")} />}
		title={t("quiz.footer.sending")}
		tone="neutral"
		visual={
			<QuizIconTile tone="neutral">
				<Loader size="sm" />
			</QuizIconTile>
		}
	/>
);

const SentCard = ({ sentAt }: { sentAt?: number }) => (
	<FooterCard
		actions={<QuizRetakeButton />}
		description={
			sentAt ? (
				<>
					{t("quiz.footer.sent-at")} <Date date={sentAt} />
				</>
			) : undefined
		}
		title={t("quiz.footer.sent")}
		tone="success"
		visual={<QuizIconTile icon="circle-check" tone="success" />}
	/>
);

const OutcomeCard = () => {
	const outcome = useQuizOutcome();
	if (!outcome) return null;
	return (
		<FooterCard
			actions={<QuizRetakeButton />}
			description={outcome.subtitle && <QuizFacts items={outcome.subtitle} />}
			title={outcome.title}
			tone={outcome.tone}
			visual={<QuizIconTile icon={outcome.icon} tone={outcome.tone} />}
		/>
	);
};

const ErrorCard = () => {
	const setState = useQuestionsStore((store) => store.setState);
	const { submit: retry } = useQuizSubmit();
	const session = useQuizAttempt();

	return (
		<FooterCard
			actions={
				<>
					<Button onClick={() => setState({ type: "answering" })} size="sm" variant="ghost">
						{t("quiz.footer.continue-editing")}
					</Button>
					<Button onClick={() => void retry()} size="sm" startIcon="refresh-cw">
						{t("quiz.footer.retry")}
					</Button>
				</>
			}
			description={t(
				session.hasLocalDraft() ? "quiz.footer.error-description" : "quiz.footer.error-pending-description",
			)}
			title={t("quiz.footer.error-title")}
			tone="error"
			visual={<QuizIconTile icon="wifi-off" tone="error" />}
		/>
	);
};

const FooterView = ({ state }: { state: QuizFooterState }) => {
	switch (state.kind) {
		case "loading":
			return <div aria-hidden className="h-14" />;
		case "answering":
			return <AnsweringCard />;
		case "sending":
			return <SendingCard />;
		case "sent":
			return <SentCard sentAt={state.sentAt} />;
		case "timed-out":
		case "scored":
			return <OutcomeCard />;
		case "error":
			return <ErrorCard />;
	}
};

export const QuizFormFooter = () => {
	const state = useQuizFooterState();

	return (
		<div aria-live="polite" className="mt-2" id={QUIZ_RESULT_ID} role="status">
			<QuizFooterTransition stateKey={state.kind}>
				<FooterView state={state} />
			</QuizFooterTransition>
		</div>
	);
};
