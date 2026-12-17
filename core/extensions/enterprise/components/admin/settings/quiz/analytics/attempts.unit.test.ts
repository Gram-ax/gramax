import { pickAttempts } from "./attempts";
import type { FormAnswer } from "./types";

const answer = (id: number, userMail: string, attemptNo: number, score: number): FormAnswer => ({
	id,
	userMail,
	createdAt: new Date(2026, 8, id),
	startedAt: null,
	timedOut: false,
	version: 0,
	attemptNo,
	attemptsOf: 3,
	score,
	successful: null,
	threshold: null,
	answers: [],
});

const answers = [
	answer(1, "a", 1, 5),
	answer(2, "b", 1, 9),
	answer(3, "a", 2, 8),
	answer(4, "a", 3, 8),
	answer(5, "b", 2, 3),
];
const scoreOf = (a: FormAnswer) => a.score ?? 0;
const ids = (list: FormAnswer[]) => list.map((a) => a.id);

describe("pickAttempts", () => {
	it("last keeps the latest attempt of each user", () => {
		expect(ids(pickAttempts(answers, "last", scoreOf))).toEqual([4, 5]);
	});

	it("first keeps the earliest attempt of each user", () => {
		expect(ids(pickAttempts(answers, "first", scoreOf))).toEqual([1, 2]);
	});

	it("best keeps the highest score, the earlier attempt on a tie", () => {
		expect(ids(pickAttempts(answers, "best", scoreOf))).toEqual([2, 3]);
	});

	it("all keeps every attempt", () => {
		expect(ids(pickAttempts(answers, "all", scoreOf))).toEqual([1, 2, 3, 4, 5]);
	});
});
