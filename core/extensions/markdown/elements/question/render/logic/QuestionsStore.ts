import type {
	AnswerType,
	AnswerValueType,
	FieldFormat,
	FieldWidth,
	QuizUser,
	TypedAnswer,
} from "@ext/markdown/elements/answer/types";
import { getAnswerType, isSingleChoice } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { Question, QuestionResult, QuizCorrect } from "@ext/markdown/elements/question/types";
import { useQuizAttempt } from "@ext/quiz/attempts/QuizAttemptProvider";
import { isEmptyAnswerValue } from "@ext/quiz/logic/isEmptyAnswerValue";
import { isIsoDate, isIsoDateRange, toIsoDate } from "@ext/quiz/logic/isoDate";
import { getResultFingerprint } from "@ext/quiz/logic/quizDraft";
import { getVisibility, isAnswerable, toConditionalQuestions, type Visibility } from "@ext/quiz/logic/visibility";
import type { StoredQuizResult } from "@ext/quiz/models/types";
import { create } from "zustand";

export interface StoredAnswer extends Omit<TypedAnswer<AnswerType>, "type"> {
	title?: string;
	showIf?: string[];
	label?: string;
	width?: FieldWidth;
	format?: FieldFormat;
	required?: boolean;
	placeholder?: string;
	pattern?: string;
	minLength?: number;
	maxLength?: number;
}

export type SelectedAnswer = Record<string, AnswerValueType<AnswerType>>;

const dropEmpty = (selected: SelectedAnswer): SelectedAnswer =>
	Object.fromEntries(Object.entries(selected).filter(([, value]) => !isEmptyAnswerValue(value)));

const isQuizUser = (value: unknown): value is QuizUser =>
	typeof value === "object" &&
	value !== null &&
	typeof (value as QuizUser).email === "string" &&
	typeof (value as QuizUser).name === "string";

const isFiniteNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value);

const isAnswerValue: Record<AnswerType, (value: unknown) => boolean> = {
	radio: (value) => typeof value === "boolean",
	checkbox: (value) => typeof value === "boolean",
	text: (value) => typeof value === "string",
	date: isIsoDate,
	user: (value) => Array.isArray(value) && value.every(isQuizUser),
	number: isFiniteNumber,
	slider: isFiniteNumber,
	scale: isFiniteNumber,
	rating: isFiniteNumber,
	ranking: isFiniteNumber,
	matrix: (value) =>
		typeof value === "string" || (Array.isArray(value) && value.every((item) => typeof item === "string")),
};

const parseStoredAnswers = (question: StoredQuestion, stored: unknown): SelectedAnswer => {
	if (typeof stored !== "object" || stored === null || Array.isArray(stored)) return {};
	const isValid = question.range ? isIsoDateRange : isAnswerValue[getAnswerType(question.type, question.multiple)];
	if (!isValid) return {};
	return Object.fromEntries(Object.entries(stored).filter(([, value]) => isValid(value))) as SelectedAnswer;
};

/** Without `today` no date default is set: the store is also created during the docportal server render. */
export const getInitialSelectedAnswers = (
	question: StoredQuestion,
	stored: unknown,
	today: string | null,
): SelectedAnswer => {
	const selected = parseStoredAnswers(question, stored);
	if (Object.keys(selected).length) return selected;
	const [placeholderId] = Object.keys(question.answers);
	if (!placeholderId) return selected;
	if (question.type === "slider" && typeof question.initial === "number")
		return { [placeholderId]: question.initial };
	if (!today || question.type !== "date" || question.range) return selected;
	return { [placeholderId]: today };
};

export interface StoredQuestion extends Omit<Question, "answers"> {
	order: number;
	selectedAnswers: SelectedAnswer;
	answers: Record<string, StoredAnswer>;
	isRequired?: boolean;
	isCorrected?: boolean;
	correctAnswers?: string[];
	correctValue?: number;
	correctValues?: Record<string, number | string>;
}

export const inDocumentOrder = (questions: Record<string, StoredQuestion>): StoredQuestion[] =>
	Object.values(questions).sort((a, b) => a.order - b.order);

const positions = new WeakMap<Record<string, StoredQuestion>, Map<string, number>>();

export const questionPosition = (questions: Record<string, StoredQuestion>, questionId: string) => {
	let byId = positions.get(questions);
	if (!byId) {
		byId = new Map(inDocumentOrder(questions).map((question, index) => [question.id, index]));
		positions.set(questions, byId);
	}
	return { index: byId.get(questionId) ?? -1, count: byId.size };
};

const renumberRanking = (question: StoredQuestion, visibility: Visibility): SelectedAnswer => {
	const positions = question.selectedAnswers as Record<string, number>;
	const visibleIds = Object.keys(question.answers).filter((answerId) => visibility.answers.has(answerId));
	const appendsNew = question.rankCount == null;
	const ordered = [
		...visibleIds.filter((id) => typeof positions[id] === "number").sort((a, b) => positions[a] - positions[b]),
		...(appendsNew ? visibleIds.filter((id) => typeof positions[id] !== "number") : []),
	];
	const next = Object.fromEntries(ordered.map((id, index) => [id, index + 1]));
	const unchanged =
		Object.keys(positions).length === ordered.length && ordered.every((id) => positions[id] === next[id]);
	return unchanged ? question.selectedAnswers : next;
};

const getVisibleSelection = (
	question: StoredQuestion,
	visibility: Visibility,
	previous: Visibility | null,
	today: string | null,
): SelectedAnswer => {
	if (!isAnswerable(visibility, question.id)) {
		return Object.keys(question.selectedAnswers).length ? {} : question.selectedAnswers;
	}
	if (previous && !isAnswerable(previous, question.id)) return getInitialSelectedAnswers(question, {}, today);
	const entries = Object.entries(question.selectedAnswers);
	const visible = entries.filter(([answerId]) => visibility.answers.has(answerId));
	if (question.type === "ranking" && visible.length) return renumberRanking(question, visibility);
	return visible.length === entries.length ? question.selectedAnswers : Object.fromEntries(visible);
};

export const applyVisibility = (
	questions: Record<string, StoredQuestion>,
	previous: Visibility | null,
	today: string | null,
): { questions: Record<string, StoredQuestion>; visibility: Visibility } => {
	const ordered = inDocumentOrder(questions);
	const selected = Object.fromEntries(ordered.map((question) => [question.id, question.selectedAnswers]));
	const visibility = getVisibility(
		toConditionalQuestions(ordered.map((question) => ({ ...question, required: question.isRequired }))),
		selected,
	);

	const next = Object.fromEntries(
		Object.entries(questions).map(([questionId, question]) => {
			const selectedAnswers = getVisibleSelection(question, visibility, previous, today);
			return [
				questionId,
				selectedAnswers === question.selectedAnswers ? question : { ...question, selectedAnswers },
			];
		}),
	);
	return { questions: next, visibility };
};

export type QuestionsStoreState = {
	passed: QuizCorrect;
	type: "loading" | "paused" | "answering" | "checking" | "finished" | "error";
	countOfCorrectAnswers?: number;
	sentAt?: number;
	retaking?: boolean;
};

export type FinishedSnapshot = Pick<QuestionsStore, "questions" | "visibility" | "state">;

const applyStoredResult = (questions: Record<string, StoredQuestion>, result: StoredQuizResult): FinishedSnapshot => {
	const next = Object.fromEntries(
		Object.entries(questions).map(([id, question]) => [
			id,
			{
				...question,
				selectedAnswers: {},
				isCorrected: undefined,
				correctAnswers: undefined,
				correctValue: undefined,
				correctValues: undefined,
			},
		]),
	);

	result.questions.forEach((questionResult) => {
		if (next[questionResult.questionId]) {
			next[questionResult.questionId] = {
				...next[questionResult.questionId],
				isCorrected: questionResult.isCorrect,
				correctAnswers: questionResult.correctAnswersIds,
				correctValue: questionResult.correctValue,
				correctValues: questionResult.correctValues,
			};
		}
	});

	result.selectedAnswers.forEach((answer) => {
		if (next[answer.questionId]) {
			next[answer.questionId] = { ...next[answer.questionId], selectedAnswers: answer.answersIds };
		}
	});

	return {
		...applyVisibility(next, null, toIsoDate(new Date())),
		state: {
			type: "finished",
			passed: result.passed,
			countOfCorrectAnswers: result.countOfCorrectAnswers,
		},
	};
};

export const getSnapshotFingerprint = ({ questions, state }: FinishedSnapshot): string =>
	getResultFingerprint(
		Object.fromEntries(Object.values(questions).map((question) => [question.id, question.selectedAnswers])),
		state.countOfCorrectAnswers,
	);

export type FocusState = "default" | "error";

export interface QuestionsStore {
	questions: Record<string, StoredQuestion>;
	visibility: Visibility;
	/** The question whose answer changed last: focus returns there when a condition hides the focused element. */
	lastChangedQuestionId: string | null;
	state: QuestionsStoreState;
	previousResult: FinishedSnapshot | null;
	focusState?: { questionId: string; state: FocusState };
	invalidInputs: Record<string, true>;
	setInputInvalid: (questionId: string, invalid: boolean) => void;
	resetStore: () => void;
	cancelRetake: () => void;
	restoreDraft: (answers: Record<string, unknown>, retaking: boolean, previousResult?: StoredQuizResult) => void;
	applyDateDefaults: (today: string) => void;
	setState: (state: Partial<QuestionsStoreState>) => void;
	selectAnswer: (questionId: string, answerId: string, value: AnswerValueType<AnswerType>) => void;
	replaceSelectedAnswers: (questionId: string, selected: SelectedAnswer) => void;
	getAnswer: (questionId: string, answerId: string) => StoredAnswer;
	getSelectedAnswers: (questionId: string) => SelectedAnswer;
	restoreStoredAnswers: (result: StoredQuizResult) => void;
	fingerprintResult: (result: StoredQuizResult) => string;
	setIsCorrectedQuestions: (result: QuestionResult[]) => void;
	setFocusedQuestion: (questionId: string, state: FocusState) => void;
}

export const createQuestionsStore = (
	questions: Record<string, StoredQuestion>,
	initialStateType: QuestionsStoreState["type"] = "loading",
) => {
	const seeded = Object.fromEntries(
		Object.entries(questions ?? {}).map(([questionId, question]) => [
			questionId,
			{
				...question,
				selectedAnswers: getInitialSelectedAnswers(question, {}, null),
			},
		]),
	);
	const initial = applyVisibility(seeded, null, null);

	return create<QuestionsStore>((set, get) => {
		const commit = (nextQuestions: Record<string, StoredQuestion>, changedQuestionId: string) => {
			const { questions, visibility } = applyVisibility(nextQuestions, get().visibility, toIsoDate(new Date()));
			set({ questions, visibility, focusState: null, lastChangedQuestionId: changedQuestionId });
		};

		return {
			questions: initial.questions,
			visibility: initial.visibility,
			lastChangedQuestionId: null,
			focusState: null,
			invalidInputs: {},
			state: { type: initialStateType, passed: false, countOfCorrectAnswers: undefined },
			previousResult: null,
			setInputInvalid: (questionId: string, invalid: boolean) => {
				const { invalidInputs } = get();
				if (!!invalidInputs[questionId] === invalid) return;
				const next = { ...invalidInputs };
				if (invalid) next[questionId] = true;
				else delete next[questionId];
				set({ invalidInputs: next });
			},
			resetStore: () => {
				const today = toIsoDate(new Date());
				const defaults = Object.fromEntries(
					Object.entries(questions ?? {}).map(([questionId, question]) => [
						questionId,
						{ ...question, selectedAnswers: getInitialSelectedAnswers(question, {}, today) },
					]),
				);
				const { state, questions: finished, visibility } = get();
				set({
					...applyVisibility(defaults, null, today),
					invalidInputs: {},
					state: { type: "answering", passed: false, countOfCorrectAnswers: undefined, retaking: true },
					previousResult: state.type === "finished" ? { state, questions: finished, visibility } : null,
				});
			},
			cancelRetake: () => {
				const { previousResult } = get();
				if (!previousResult) return;
				set({ ...previousResult, previousResult: null, invalidInputs: {}, focusState: null });
			},
			restoreDraft: (answers, retaking, previousResult) => {
				const today = toIsoDate(new Date());
				const restored = Object.fromEntries(
					Object.entries(questions ?? {}).map(([questionId, question]) => [
						questionId,
						{
							...question,
							selectedAnswers: getInitialSelectedAnswers(question, answers[questionId], today),
						},
					]),
				);
				set({
					...applyVisibility(restored, null, today),
					invalidInputs: {},
					state: { type: "answering", passed: false, countOfCorrectAnswers: undefined, retaking },
					previousResult: previousResult ? applyStoredResult(get().questions, previousResult) : null,
				});
			},
			applyDateDefaults: (today: string) =>
				set(({ questions, visibility }) => ({
					questions: Object.fromEntries(
						Object.entries(questions).map(([questionId, question]) => {
							if (!isAnswerable(visibility, questionId) || Object.keys(question.selectedAnswers).length)
								return [questionId, question];
							const selectedAnswers = getInitialSelectedAnswers(question, {}, today);
							return [
								questionId,
								Object.keys(selectedAnswers).length ? { ...question, selectedAnswers } : question,
							];
						}),
					),
				})),
			setState: (state: Partial<QuestionsStoreState>) => {
				const oldState = get().state;
				const finished = state.type === "finished";
				return set({
					state: { ...oldState, ...state, ...(finished && { retaking: false }) },
					...(finished && { previousResult: null }),
				});
			},
			selectAnswer: (questionId: string, answerId: string, value?: AnswerValueType<AnswerType>) => {
				const { questions } = get();

				const question = questions[questionId];
				if (!question) return;

				const answer = question.answers[answerId];
				if (!answer) return;

				const newValue = value ?? !answer.value;
				let newSelectedAnswers: SelectedAnswer = {};

				if (isSingleChoice(question.type, question.multiple) && newValue) {
					newSelectedAnswers = { [answerId]: newValue };
				} else {
					if (newValue) {
						newSelectedAnswers = { ...question.selectedAnswers, [answerId]: newValue };
					} else {
						newSelectedAnswers = { ...question.selectedAnswers };
						delete newSelectedAnswers[answerId];
					}
				}

				commit(
					{ ...questions, [questionId]: { ...question, selectedAnswers: newSelectedAnswers } },
					questionId,
				);
			},
			replaceSelectedAnswers: (questionId: string, selected: SelectedAnswer) => {
				const { questions } = get();
				const question = questions[questionId];
				if (!question) return;
				const next = dropEmpty(selected);
				commit({ ...questions, [questionId]: { ...question, selectedAnswers: next } }, questionId);
			},
			getAnswer: (questionId: string, answerId: string) => {
				const { questions } = get();
				return questions[questionId]?.answers[answerId];
			},
			getSelectedAnswers: (questionId: string) => {
				const { questions } = get();
				return questions[questionId].selectedAnswers;
			},
			setIsCorrectedQuestions: (results: QuestionResult[]) => {
				const { questions } = get();
				const newQuestions = { ...questions };

				results.forEach((result) => {
					newQuestions[result.questionId].isCorrected = result.isCorrect;
					newQuestions[result.questionId].correctAnswers = result.correctAnswersIds;
					newQuestions[result.questionId].correctValue = result.correctValue;
					newQuestions[result.questionId].correctValues = result.correctValues;
				});

				set({ questions: newQuestions });
			},
			setFocusedQuestion: (questionId: string, state: FocusState) => {
				set({
					focusState: { questionId, state },
				});
			},
			restoreStoredAnswers: (result: StoredQuizResult) => {
				set({ ...applyStoredResult(get().questions, result), previousResult: null });
			},
			fingerprintResult: (result) => getSnapshotFingerprint(applyStoredResult(get().questions, result)),
		};
	});
};

export const useCheckAnswers = () => useQuizAttempt().submit;
