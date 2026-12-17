import type { QuestionsStoreApi } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import {
	getInitialSelectedAnswers,
	getSnapshotFingerprint,
} from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { toIsoDate } from "./isoDate";
import { removeQuizDraft, writeQuizDraft } from "./quizDraft";

export const DRAFT_WRITE_DELAY_MS = 300;

type DraftSource = Pick<QuestionsStoreApi, "getState" | "subscribe">;

export const bindQuizDraftWriter = (source: DraftSource, key: string, signature: string): (() => void) => {
	let timer: ReturnType<typeof setTimeout> | null = null;

	const cancel = () => {
		if (timer === null) return;
		clearTimeout(timer);
		timer = null;
	};

	const persist = () => {
		timer = null;
		const { state, questions, previousResult } = source.getState();
		if (state.type === "loading" || state.type === "paused" || state.type === "finished") return;

		const answers = Object.fromEntries(Object.values(questions).map((q) => [q.id, q.selectedAnswers]));
		const retake = !!state.retaking;
		const today = toIsoDate(new Date());
		const untouched = Object.values(questions).every(
			(q) => JSON.stringify(q.selectedAnswers) === JSON.stringify(getInitialSelectedAnswers(q, {}, today)),
		);
		if (untouched && !retake) return removeQuizDraft(key);
		writeQuizDraft(key, signature, {
			retake,
			previousResult: retake && previousResult ? getSnapshotFingerprint(previousResult) : null,
			answers,
		});
	};

	const onChange = () => {
		const { state } = source.getState();
		if (state.type === "loading" || state.type === "paused") return;
		cancel();
		if (state.type === "finished") return removeQuizDraft(key);
		timer = setTimeout(persist, DRAFT_WRITE_DELAY_MS);
	};

	const flush = () => {
		if (timer === null) return;
		cancel();
		persist();
	};

	const unsubscribe = source.subscribe(onChange);
	window.addEventListener("pagehide", flush);
	return () => {
		unsubscribe();
		window.removeEventListener("pagehide", flush);
		flush();
	};
};
