import type { AttemptMode, FormAnswer } from "./types";

type Chooser = (candidate: FormAnswer, current: FormAnswer, scoreOf: (a: FormAnswer) => number) => boolean;

export const CHOOSERS: Record<Exclude<AttemptMode, "all">, Chooser> = {
	last: (candidate, current) => candidate.attemptNo > current.attemptNo,
	first: (candidate, current) => candidate.attemptNo < current.attemptNo,
	best: (candidate, current, scoreOf) => {
		const diff = scoreOf(candidate) - scoreOf(current);
		return diff > 0 || (diff === 0 && candidate.attemptNo < current.attemptNo);
	},
};

export const pickAttempts = <T extends FormAnswer>(
	answers: T[],
	mode: AttemptMode,
	scoreOf: (a: FormAnswer) => number,
): T[] => {
	if (mode === "all") return [...answers];
	const beats = CHOOSERS[mode];
	const chosen = new Map<string, T>();
	for (const answer of answers) {
		const current = chosen.get(answer.userMail);
		if (!current || beats(answer, current, scoreOf)) chosen.set(answer.userMail, answer);
	}
	return answers.filter((answer) => chosen.get(answer.userMail) === answer);
};
