import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import DateUtils from "@core-ui/utils/dateUtils";
import { pluralForm } from "@ext/conditions/logic/formatLinksCount";
import t from "@ext/localization/locale/translate";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { useCheckAnswers } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import type { QuizCorrect } from "@ext/markdown/elements/question/types";
import { type QuizFooterState, useQuizFooterState } from "@ext/quiz/hooks/useQuizFooterState";
import { useQuizSubmit } from "@ext/quiz/hooks/useQuizSubmit";
import { Button, LoadingButtonTemplate } from "@ui-kit/Button";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { Loader } from "@ui-kit/Loader";
import type { ReactNode } from "react";
import { tv } from "tailwind-variants";
import { QuizFooterTransition } from "./QuizFooterTransition";
import { QuizSubmitButton } from "./QuizSubmitButton";

type Tone = "neutral" | "success" | "error";

const cardStyles = tv({
	base: "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3 py-2.5",
	variants: {
		tone: {
			neutral: "border-secondary-border bg-secondary-bg",
			success: "border-status-success-secondary-border bg-status-success-bg",
			error: "border-status-error-secondary-border bg-status-error-bg",
		},
	},
});

const tileStyles = tv({
	base: "grid size-8 shrink-0 place-items-center rounded-md",
	variants: {
		tone: {
			neutral: "bg-secondary-bg-hover text-muted",
			success: "bg-status-success-primary-bg text-status-success",
			error: "bg-status-error-primary-bg text-status-error",
		},
	},
});

const ringStyles = tv({
	base: "relative grid size-9 shrink-0 place-items-center",
	variants: {
		tone: {
			neutral: "text-muted",
			success: "text-status-success",
			error: "text-status-error",
		},
	},
});

interface FooterCardProps {
	tone: Tone;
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

const IconTile = ({ tone, icon, children }: { tone: Tone; icon?: IconCode; children?: ReactNode }) => (
	<div className={tileStyles({ tone })}>{children ?? <Icon className="size-4" icon={icon} />}</div>
);

const RING_RADIUS = 19;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

const ScoreRing = ({ percent, tone }: { percent: number; tone: Tone }) => (
	<div className={ringStyles({ tone })}>
		<svg aria-hidden className="absolute inset-0 -rotate-90" viewBox="0 0 48 48">
			<circle cx="24" cy="24" fill="none" opacity={0.2} r={RING_RADIUS} stroke="currentColor" strokeWidth="5" />
			<circle
				className="transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
				cx="24"
				cy="24"
				fill="none"
				r={RING_RADIUS}
				stroke="currentColor"
				strokeDasharray={RING_LENGTH}
				strokeDashoffset={RING_LENGTH * (1 - percent / 100)}
				strokeLinecap="round"
				strokeWidth="5"
			/>
		</svg>
		<span className="text-[0.625rem] font-medium tabular-nums text-primary-fg">{percent}%</span>
	</div>
);

const RetakeButton = () => {
	const canRetake = !!ArticlePropsService.value?.quiz?.canRetake;
	const reset = useQuestionsStore((store) => store.resetStore);
	if (!canRetake) return null;

	return (
		<Button onClick={reset} size="sm" startIcon="rotate-ccw">
			{t("quiz.footer.retake")}
		</Button>
	);
};

const AnsweringCard = () => {
	const { unanswered, invalid } = useQuizSubmit();
	const actions = <QuizSubmitButton />;

	if (invalid.length)
		return (
			<FooterCard
				actions={actions}
				description={t("quiz.footer.invalid.description")}
				title={t("quiz.footer.invalid.title")}
				tone="neutral"
				visual={<IconTile icon="triangle-alert" tone="neutral" />}
			/>
		);

	if (unanswered.length)
		return (
			<FooterCard
				actions={actions}
				description={t(`quiz.footer.unanswered.${pluralForm(unanswered.length)}`, { count: unanswered.length })}
				title={t("quiz.footer.unanswered.title")}
				tone="neutral"
				visual={<IconTile icon="list-todo" tone="neutral" />}
			/>
		);

	return (
		<FooterCard
			actions={actions}
			description={t("quiz.footer.ready.description")}
			title={t("quiz.footer.ready.title")}
			tone="neutral"
			visual={<IconTile icon="check-check" tone="neutral" />}
		/>
	);
};

const SendingCard = () => (
	<FooterCard
		actions={<LoadingButtonTemplate disabled size="sm" text={t("quiz.footer.sending-button")} />}
		title={t("quiz.footer.sending")}
		tone="neutral"
		visual={
			<IconTile tone="neutral">
				<Loader size="sm" />
			</IconTile>
		}
	/>
);

const formatTime = (timestamp: number) => DateUtils.formatDate(timestamp, { hour: "2-digit", minute: "2-digit" });

const SentCard = ({ sentAt }: { sentAt?: number }) => (
	<FooterCard
		actions={<RetakeButton />}
		description={sentAt && t("quiz.footer.sent-at", { time: formatTime(sentAt) })}
		title={t("quiz.footer.sent")}
		tone="success"
		visual={<IconTile icon="circle-check" tone="success" />}
	/>
);

const resultTone = (passed: QuizCorrect): Tone => (passed === false ? "error" : passed ? "success" : "neutral");

const resultTitle = (passed: QuizCorrect) =>
	passed === true ? t("quiz.footer.passed") : passed === false ? t("quiz.footer.failed") : t("quiz.footer.result");

const ScoreCard = ({ percent, correct, total, passed }: Extract<QuizFooterState, { kind: "scored" }>) => {
	const tone = resultTone(passed);
	const mistakes = total - correct;

	return (
		<FooterCard
			actions={<RetakeButton />}
			description={
				mistakes
					? t(`quiz.footer.mistakes.${pluralForm(mistakes)}`, { count: mistakes })
					: t("quiz.footer.no-mistakes")
			}
			title={`${resultTitle(passed)} · ${t("quiz.footer.score", { correct, total })}`}
			tone={tone}
			visual={<ScoreRing percent={percent} tone={tone} />}
		/>
	);
};

const ErrorCard = () => {
	const setState = useQuestionsStore((store) => store.setState);
	const retry = useCheckAnswers();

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
			description={t("quiz.footer.error-description")}
			title={t("quiz.footer.error-title")}
			tone="error"
			visual={<IconTile icon="wifi-off" tone="error" />}
		/>
	);
};

const FooterView = ({ state }: { state: QuizFooterState }) => {
	switch (state.kind) {
		case "loading":
			return <div aria-hidden className="h-[4.75rem]" />;
		case "answering":
			return <AnsweringCard />;
		case "sending":
			return <SendingCard />;
		case "sent":
			return <SentCard sentAt={state.sentAt} />;
		case "scored":
			return <ScoreCard {...state} />;
		case "error":
			return <ErrorCard />;
	}
};

export const QuizFormFooter = () => {
	const state = useQuizFooterState();

	return (
		<div aria-live="polite" className="mt-2" role="status">
			<QuizFooterTransition stateKey={state.kind}>
				<FooterView state={state} />
			</QuizFooterTransition>
		</div>
	);
};
