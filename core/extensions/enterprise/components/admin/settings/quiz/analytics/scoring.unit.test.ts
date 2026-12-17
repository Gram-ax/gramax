import { getQuizFixture } from "@sb/quizAnalyticsFixtures";
import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import { toFormData } from "./formData";
import { indexStoredQuestions, isScored, scoreAnswer, scoreAnswerAt } from "./scoring";
import type { FormVersion } from "./types";

const ib = toFormData(101, getQuizFixture("ib").dto);

describe("scoreAnswer on the IB fixture", () => {
	it("matches the stored score and result of every answer", () => {
		const mismatches = ib.answers.filter((answer) => {
			const scored = scoreAnswer(ib.versions[answer.version], answer);
			return scored.score !== answer.score || scored.passed !== answer.successful;
		});
		expect(ib.answers.length).toBeGreaterThan(300);
		expect(mismatches).toEqual([]);
	});

	it("covers both passed and failed attempts and attempts with a hidden question", () => {
		expect(ib.answers.some((a) => a.successful === true)).toBe(true);
		expect(ib.answers.some((a) => a.successful === false)).toBe(true);
		const hidden = ib.answers.filter((a) => scoreAnswer(ib.versions[a.version], a).scored === 15);
		expect(hidden.length).toBeGreaterThan(0);
		expect(ib.answers.some((a) => scoreAnswer(ib.versions[a.version], a).scored === 16)).toBe(true);
	});

	it("ignores a stored answer of a hidden question", () => {
		const stale = ib.answers.filter((a) => {
			const { scored } = scoreAnswer(ib.versions[a.version], a);
			return scored === 15 && a.answers.some((x) => x.questionId === "ib-16");
		});
		expect(stale.length).toBeGreaterThan(0);
		for (const a of stale) expect(scoreAnswer(ib.versions[a.version], a).ok["ib-16"]).toBeUndefined();
	});

	it("lets the threshold argument replace the version threshold", () => {
		const answer = ib.answers.find((a) => a.score !== null && a.score >= 8 && a.successful === false);
		if (!answer) throw new Error("fixture has no near-miss attempt");
		const version = ib.versions[answer.version];
		expect(scoreAnswer(version, answer, undefined, 8).passed).toBe(true);
		expect(scoreAnswer(version, answer, undefined, 16).passed).toBe(false);
	});

	it("changes ok only for the overridden question", () => {
		const answer = ib.answers.find((a) => a.answers.some((x) => x.questionId === "ib-2"));
		if (!answer) throw new Error("fixture has no answer to ib-2");
		const version = ib.versions[answer.version];
		const base = scoreAnswer(version, answer);
		const chosen = Object.keys(answer.answers.find((x) => x.questionId === "ib-2")?.answersIds ?? {});
		const next = scoreAnswer(version, answer, { questionId: "ib-2", answerIds: chosen });
		expect(next.ok["ib-2"]).toBe(true);
		expect({ ...next.ok, "ib-2": base.ok["ib-2"] }).toEqual(base.ok);
		expect(next.score - base.score).toBe(base.ok["ib-2"] ? 0 : 1);
	});
});

const question = (
	extra: Partial<QuizStoredQuestion> & Pick<QuizStoredQuestion, "id" | "type">,
): QuizStoredQuestion => ({
	title: extra.id,
	answers: [],
	...extra,
});

describe("isScored", () => {
	it("scores choice questions with a marked key only", () => {
		const options = [
			{ id: "a", title: "a", correct: true },
			{ id: "b", title: "b", correct: false },
		];
		expect(isScored(question({ id: "1", type: "one", answers: options }))).toBe(true);
		expect(
			isScored(question({ id: "2", type: "one", answers: options.map((o) => ({ ...o, correct: false })) })),
		).toBe(false);
		expect(isScored(question({ id: "3", type: "text", answers: options }))).toBe(false);
	});

	it("follows structured scorers", () => {
		expect(isScored(question({ id: "n", type: "number", correctValue: 3 }))).toBe(true);
		expect(isScored(question({ id: "n", type: "number" }))).toBe(false);
		expect(isScored(question({ id: "r", type: "rating", correctValue: 4 }))).toBe(true);
	});
});

describe("indexStoredQuestions", () => {
	it("keys questions and their answers by id and fills the answer type", () => {
		const indexed = indexStoredQuestions([
			question({ id: "m", type: "many", answers: [{ id: "x", title: "x", correct: true }] }),
		]);
		expect(indexed.get("m")?.answers.x.type).toBe("checkbox");
	});
});

describe("scoreAnswer without a threshold", () => {
	it("requires every answered scored question to be correct", () => {
		const version: FormVersion = {
			index: 0,
			hash: "h",
			firstAnswerAt: new Date(),
			latestAt: new Date(),
			settings: { mode: "test" },
			questions: [
				question({
					id: "q1",
					type: "one",
					answers: [
						{ id: "a", title: "a", correct: true },
						{ id: "b", title: "b", correct: false },
					],
				}),
			],
		};
		const base = {
			id: 1,
			userMail: "u",
			createdAt: new Date(),
			startedAt: null,
			timedOut: false,
			version: 0,
			attemptNo: 1,
			attemptsOf: 1,
			score: null,
			successful: null,
			threshold: null,
		};
		expect(scoreAnswer(version, { ...base, answers: [{ questionId: "q1", answersIds: { a: true } }] }).passed).toBe(
			true,
		);
		expect(scoreAnswer(version, { ...base, answers: [{ questionId: "q1", answersIds: { b: true } }] }).passed).toBe(
			false,
		);
	});
});

describe("scoreAnswerAt", () => {
	const choice = (id: string, required: boolean) =>
		question({
			id,
			type: "one",
			required,
			answers: [
				{ id: `${id}a`, title: "a", correct: true },
				{ id: `${id}b`, title: "b", correct: false },
			],
		});
	const version: FormVersion = {
		index: 0,
		hash: "h",
		firstAnswerAt: new Date(),
		latestAt: new Date(),
		settings: { mode: "test" },
		questions: [choice("q1", true), choice("q2", false)],
	};
	const skipped = {
		id: 1,
		userMail: "u",
		createdAt: new Date(),
		startedAt: null,
		timedOut: false,
		version: 0,
		attemptNo: 1,
		attemptsOf: 1,
		score: null,
		successful: null,
		threshold: null,
		answers: [{ questionId: "q1", answersIds: { q1a: true } }],
	};

	it("passes an attempt that skipped an optional scored question by default and with all", () => {
		expect(scoreAnswerAt(version, skipped, undefined, undefined).passed).toBe(true);
		expect(scoreAnswerAt(version, skipped, undefined, null).passed).toBe(true);
	});

	it("lets all override the version threshold", () => {
		const strictAnswer = { ...skipped, threshold: 2 };
		expect(scoreAnswerAt(version, strictAnswer, undefined, undefined).passed).toBe(false);
		expect(scoreAnswerAt(version, strictAnswer, undefined, null).passed).toBe(true);
	});

	it("reports no result when no scored question is visible and counts scored questions of the whole version", () => {
		const empty = scoreAnswerAt(version, { ...skipped, answers: [] }, undefined, undefined);
		expect(empty.scoredTotal).toBe(2);
		expect(empty.passed).toBeNull();
		const unscored: FormVersion = { ...version, questions: [question({ id: "t", type: "text", answers: [] })] };
		expect(scoreAnswerAt(unscored, { ...skipped, answers: [] }, undefined, undefined)).toMatchObject({
			passed: null,
			scoredTotal: 0,
		});
	});
	it("keeps the stored empty timeout failure and distinguishes hypothetical recalculation", () => {
		const timed = { ...skipped, timedOut: true, score: 0, successful: false, answers: [] };
		expect(scoreAnswerAt(version, timed, undefined, undefined).passed).toBe(false);
		expect(
			scoreAnswerAt(
				version,
				{ ...timed, answers: skipped.answers, score: 1, successful: true },
				undefined,
				undefined,
			).passed,
		).toBe(true);
		expect(scoreAnswerAt(version, { ...timed, answers: skipped.answers }, undefined, 1).passed).toBe(true);
		expect(timed.timedOut).toBe(true);
	});
});
