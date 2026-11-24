import type { QuizCorrect } from "@ext/markdown/elements/question/types";

export const keepFirstCorrect = (flags: QuizCorrect[]): QuizCorrect[] => {
	let seen = false;
	return flags.map((flag) => {
		if (flag !== true) return flag;
		if (seen) return false;
		seen = true;
		return true;
	});
};
