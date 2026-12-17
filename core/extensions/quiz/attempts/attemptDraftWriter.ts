import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import type { QuestionsStoreApi } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { inDocumentOrder } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import type { QuizAttemptTransport } from "./attemptState";
import { getQuizRequestErrorCode, isAttemptConflict } from "./quizAttemptRequest";

export type DraftSaveStatus = "saved" | "pending" | "saving" | "error";

export const getAttemptAnswers = (questions: QuestionsStoreApi) =>
	inDocumentOrder(questions.getState().questions).map((question) => ({
		questionId: question.id,
		answersIds: question.selectedAnswers,
	}));

const answersFingerprint = (answers: CheckAnswer[]) =>
	JSON.stringify(
		answers
			.filter((answer) => Object.keys(answer.answersIds).length > 0)
			.map((answer) => [
				answer.questionId,
				Object.entries(answer.answersIds).sort(([left], [right]) => left.localeCompare(right)),
			])
			.sort(([left], [right]) => String(left).localeCompare(String(right))),
	);

interface DraftWriterOptions {
	questions: QuestionsStoreApi;
	attemptId: number;
	initialAnswers: CheckAnswer[];
	saveCurrentDraft?: boolean;
	save: QuizAttemptTransport["save"];
	onStatus: (status: DraftSaveStatus) => void;
	onConflict: () => void;
	onUnexpectedError: (error: unknown) => void;
}

export const bindAttemptDraftWriter = ({
	questions,
	attemptId,
	initialAnswers,
	saveCurrentDraft = false,
	save,
	onStatus,
	onConflict,
	onUnexpectedError,
}: DraftWriterOptions) => {
	const controller = new AbortController();
	let disposed = false;
	let acknowledged = 0;
	let inFlight = false;
	let answers = getAttemptAnswers(questions);
	let fingerprint = answersFingerprint(answers);
	let revision = saveCurrentDraft || fingerprint !== answersFingerprint(initialAnswers) ? 1 : 0;
	let timer: ReturnType<typeof setTimeout> | null = null;
	const cancelTimer = () => {
		if (timer !== null) clearTimeout(timer);
		timer = null;
	};
	const persist = async () => {
		cancelTimer();
		if (disposed || inFlight || revision === acknowledged) return;
		const savingRevision = revision;
		inFlight = true;
		onStatus("saving");
		try {
			await save(attemptId, answers, controller.signal);
			if (disposed) return;
			acknowledged = savingRevision;
			if (revision === acknowledged) onStatus("saved");
		} catch (error) {
			if (disposed) return;
			const code = getQuizRequestErrorCode(error);
			if (isAttemptConflict(code)) {
				dispose();
				onConflict();
				return;
			}
			if (!code) {
				dispose();
				onUnexpectedError(error);
				return;
			}
			onStatus("error");
		} finally {
			inFlight = false;
		}
		if (!disposed && revision > savingRevision && timer === null) void persist();
	};
	const unsubscribe = questions.subscribe(() => {
		const next = getAttemptAnswers(questions);
		const nextFingerprint = answersFingerprint(next);
		if (nextFingerprint === fingerprint) return;
		fingerprint = nextFingerprint;
		answers = next;
		revision++;
		cancelTimer();
		onStatus("pending");
		timer = setTimeout(() => void persist(), 1000);
	});
	const dispose = () => {
		disposed = true;
		cancelTimer();
		controller.abort();
		unsubscribe();
	};
	const retry = () => {
		if (!disposed) void persist();
	};
	if (revision > 0) {
		onStatus("pending");
		timer = setTimeout(() => void persist(), 1000);
	} else {
		onStatus("saved");
	}
	return { dispose, retry };
};
