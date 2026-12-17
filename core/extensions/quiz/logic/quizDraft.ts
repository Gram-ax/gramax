const DRAFT_VERSION = 2;
const KEY_PREFIX = "gramax-quiz-draft:";

export interface QuizDraft {
	retake: boolean;
	previousResult: string | null;
	answers: Record<string, unknown>;
}

export interface QuizDraftScope {
	workspace: string;
	catalog: string;
	path: string;
	email: string;
}

export interface SignedQuestion {
	id: string;
	type: string;
	multiple?: boolean;
	answers: Record<string, unknown>;
}

export const getQuizDraftKey = ({ workspace, catalog, path, email }: QuizDraftScope): string =>
	KEY_PREFIX + JSON.stringify([workspace, catalog, path, email.toLowerCase()]);

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

const hash = (source: string): string => {
	let value = FNV_OFFSET;
	for (let index = 0; index < source.length; index++) {
		value = Math.imul(value ^ source.charCodeAt(index), FNV_PRIME) >>> 0;
	}
	return value.toString(16);
};

export const getQuestionsSignature = (questions: readonly SignedQuestion[]): string =>
	hash(
		questions
			.map((question) =>
				[
					question.id,
					question.type,
					question.multiple ? "m" : "",
					Object.keys(question.answers).join(","),
				].join(":"),
			)
			.join("|"),
	);

export const getResultFingerprint = (
	selectedAnswers: Record<string, unknown>,
	countOfCorrectAnswers: number | undefined,
): string =>
	hash(
		JSON.stringify([
			countOfCorrectAnswers ?? null,
			Object.keys(selectedAnswers)
				.sort()
				.map((questionId) => [questionId, selectedAnswers[questionId]]),
		]),
	);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

export const serializeQuizDraft = (signature: string, draft: QuizDraft): string =>
	JSON.stringify({
		version: DRAFT_VERSION,
		signature,
		retake: draft.retake,
		previousResult: draft.previousResult,
		answers: draft.answers,
	});

export const parseQuizDraft = (raw: string | null, signature: string): QuizDraft | null => {
	if (!raw) return null;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!isPlainObject(parsed)) return null;
		if (parsed.version !== DRAFT_VERSION || parsed.signature !== signature) return null;
		if (typeof parsed.retake !== "boolean" || !isPlainObject(parsed.answers)) return null;
		const { previousResult } = parsed;
		if (previousResult !== null && typeof previousResult !== "string") return null;
		return { retake: parsed.retake, previousResult: previousResult as string | null, answers: parsed.answers };
	} catch {
		return null;
	}
};

const withStorage = <T>(action: (storage: Storage) => T, fallback: T): T => {
	try {
		if (typeof window === "undefined") return fallback;
		return action(window.localStorage);
	} catch {
		return fallback;
	}
};

export const removeQuizDraft = (key: string): void => withStorage((storage) => storage.removeItem(key), undefined);

export const removeLegacyQuestionsStorage = (): void =>
	withStorage((storage) => storage.removeItem("local-questions-storage"), undefined);

export const writeQuizDraft = (key: string, signature: string, draft: QuizDraft): void =>
	withStorage((storage) => storage.setItem(key, serializeQuizDraft(signature, draft)), undefined);

export const readQuizDraft = (key: string, signature: string): QuizDraft | null => {
	const raw = withStorage((storage) => storage.getItem(key), null);
	const draft = parseQuizDraft(raw, signature);
	if (raw && !draft) removeQuizDraft(key);
	return draft;
};
