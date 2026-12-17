import t, { pluralize } from "@ext/localization/locale/translate";
import type { AttemptState } from "@ext/quiz/attempts/attemptState";
import type { QuizFact } from "@ext/quiz/components/QuizFacts";
import type { QuizTone } from "@ext/quiz/components/QuizIconTile";
import type { QuizLimits } from "@ext/quiz/hooks/useQuizLimits";
import type { QuizOutcome } from "@ext/quiz/hooks/useQuizOutcome";
import type { QuizSettings } from "@ext/quiz/models/types";
import type { IconCode } from "@ui-kit/Icon";

export type AttemptCardAction = "start" | "retry-submit" | "resync" | "retry-draft";

export interface AttemptCardInput {
	state: Pick<
		AttemptState,
		"phase" | "attempt" | "attemptsLeft" | "submitReason" | "errorCode" | "draftStatus" | "busy" | "result"
	>;
	settings?: QuizSettings;
	limits: QuizLimits;
	total: number;
	answered: number;
	outcome: QuizOutcome | null;
}

export interface AttemptCard {
	label: string;
	icon: IconCode;
	tone: QuizTone;
	title?: string;
	timedTitle?: (time: string) => string;
	subtitle?: QuizFact[];
	error: boolean;
	action?: AttemptCardAction;
}

const isHiddenUnrestricted = ({ state, limits }: AttemptCardInput) =>
	!limits.restricted && state.phase !== "error" && state.phase !== "unsupported";

const introFacts = ({ state, settings }: AttemptCardInput, exhausted: boolean) => {
	const facts: QuizFact[] = [];
	const limit = settings?.canRetake ? settings.maxAttempts : 1;
	const inAttempt =
		!!limit &&
		state.phase !== "loading" &&
		state.phase !== "unsupported" &&
		state.phase !== "active" &&
		!exhausted &&
		state.attemptsLeft > 0;
	if (inAttempt)
		facts.push({
			label: t("quiz.attempt.fact.attempt"),
			value: t("quiz.attempt.of", { count: Math.max(1, limit - state.attemptsLeft + 1), total: limit }),
		});
	if (settings?.countOfCorrectAnswers !== undefined)
		facts.push({ label: t("quiz.attempt.fact.passing"), value: String(settings.countOfCorrectAnswers) });
	return facts;
};

const introTitle = ({ state, settings, limits, total, answered }: AttemptCardInput) => {
	if (state.phase === "active") return t("quiz.attempt.progress", { count: answered, total });
	const questions = pluralize(total, {
		one: t("quiz.attempt.questions.one"),
		few: t("quiz.attempt.questions.few"),
		many: t("quiz.attempt.questions.many"),
	});
	if (!limits.timed) return questions;
	return t("quiz.attempt.summary", { time: t("quiz.attempt.minutes", { count: settings?.timeLimit }), questions });
};

export const deriveAttemptCard = (input: AttemptCardInput): AttemptCard | null => {
	if (isHiddenUnrestricted(input)) return null;
	const { state, limits, total, answered, outcome } = input;
	const finished = state.phase === "finished";
	const exhausted = state.attemptsLeft === 0 && !state.attempt;
	const timedOut = state.submitReason === "timeout";
	const card: AttemptCard = {
		label: timedOut ? t("quiz.attempt.timed-out") : t("quiz.attempt.title"),
		icon: timedOut ? "timer-off" : limits.timed ? "timer" : "list-checks",
		tone: timedOut ? "error" : "neutral",
		title: introTitle(input),
		timedTitle:
			state.phase === "active" && limits.timed
				? (time) => t("quiz.attempt.progress-timed", { time, count: answered, total })
				: undefined,
		error: false,
	};
	const facts = introFacts(input, exhausted);
	const withStatus = (status: string, error = false) => ({ ...card, subtitle: [{ label: status }], error });

	if (limits.restricted && state.phase === "ready" && !timedOut) {
		if (limits.timed) facts.push({ label: t("quiz.attempt.no-pause") });
		return { ...card, subtitle: facts, action: "start" };
	}
	if (state.phase === "unsupported")
		return { ...withStatus(t("editor.question.attempt-errors.unsupported")), title: undefined };
	if (state.errorCode && (limits.restricted || state.submitReason !== "manual"))
		return {
			...withStatus(t(`editor.question.attempt-errors.${state.errorCode}`), true),
			title: timedOut ? card.label : card.title,
			action: state.submitReason === "manual" ? undefined : timedOut ? "retry-submit" : "resync",
		};
	if (finished) return null;
	if (exhausted) return exhaustedCard(card, outcome);
	if (state.busy) return withStatus(t("quiz.footer.sending"));
	if (state.attempt)
		return {
			...withStatus(t(`quiz.attempt.draft.${state.draftStatus}`), state.draftStatus === "error"),
			action: state.draftStatus === "error" ? "retry-draft" : undefined,
		};
	return { ...card, subtitle: facts.length ? facts : undefined };
};

const exhaustedCard = (card: AttemptCard, outcome: QuizOutcome | null): AttemptCard => {
	const headline = t("quiz.attempt.exhausted");
	const facts = outcome ? [{ label: outcome.title }, ...(outcome.subtitle ?? [])] : [];
	return {
		...card,
		label: headline,
		title: headline,
		tone: "error",
		subtitle: facts.length ? facts : undefined,
	};
};
