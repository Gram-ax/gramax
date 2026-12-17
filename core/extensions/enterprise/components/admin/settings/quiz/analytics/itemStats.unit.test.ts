import { getQuizFixture } from "@sb/quizAnalyticsFixtures";
import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import { pickAttempts } from "./attempts";
import { toFormData } from "./formData";
import { discriminationGrade, itemStats, MIN_ITEM_N } from "./itemStats";
import { scoreAnswer } from "./scoring";
import type { ScoredAnswer } from "./types";

const ib = toFormData(101, getQuizFixture("ib").dto);
const version = ib.latest;

const scoredLatest = (): ScoredAnswer[] =>
	ib.answers
		.filter((answer) => answer.version === version.index)
		.map((answer) => ({ ...answer, ...scoreAnswer(version, answer) }));

const lastPerPerson = (all: ScoredAnswer[]): ScoredAnswer[] =>
	pickAttempts(all, "last", (a) => (a as ScoredAnswer).score) as ScoredAnswer[];

const byTitle = (title: string) => {
	const question = version.questions.find((q) => q.title.startsWith(title));
	if (!question) throw new Error(`no question ${title}`);
	return question;
};

describe("itemStats on the IB fixture", () => {
	const scored = lastPerPerson(scoredLatest());
	const stats = itemStats(scored, version.questions);
	const statOf = (title: string) => {
		const stat = stats.find((s) => s.questionId === byTitle(title).id);
		if (!stat) throw new Error("no stat");
		return stat;
	};

	it("flags the lost-laptop item as a probably wrong key", () => {
		const stat = statOf("Вы потеряли рабочий ноутбук");
		const reporting = byTitle("Вы потеряли рабочий ноутбук").answers.find((a) =>
			a.title.startsWith("Сразу сообщить в службу ИБ"),
		);
		expect(stat.flags).toContain("key");
		expect(stat.likelyKey).toBe(reporting?.id);
	});

	it("flags the easy password-storage item", () => {
		const stat = statOf("Где хранить рабочие пароли");
		expect(stat.n).toBeGreaterThanOrEqual(MIN_ITEM_N);
		expect(stat.flags).toContain("easy");
		expect(stat.flags).not.toContain("key");
	});

	it("reports option shares that sum to one for a single-choice item", () => {
		const stat = statOf("Где хранить рабочие пароли");
		const total = stat.options.reduce((sum, o) => sum + o.share, 0);
		expect(total).toBeCloseTo(1, 5);
	});

	it("never leaks NaN", () => {
		for (const stat of stats) {
			expect(Number.isNaN(stat.p) || Number.isNaN(stat.d)).toBe(false);
		}
	});

	it("keeps p but drops flags below the participant threshold", () => {
		const few = scored.slice(0, MIN_ITEM_N - 1);
		const stat = itemStats(few, version.questions).find(
			(s) => s.questionId === byTitle("Где хранить рабочие пароли").id,
		);
		expect(stat?.n).toBe(MIN_ITEM_N - 1);
		expect(stat?.flags).toEqual([]);
		expect(stat?.p).toBeGreaterThan(0);
	});

	it("returns a zeroed stat for no participants", () => {
		const question = byTitle("Где хранить рабочие пароли");
		expect(itemStats([], [question])).toEqual([
			{ questionId: question.id, n: 0, p: 0, d: 0, options: [], flags: [] },
		]);
	});
});

describe("itemStats flags on synthetic data", () => {
	const question: QuizStoredQuestion = {
		id: "q",
		title: "q",
		type: "one",
		answers: [
			{ id: "a", title: "a", correct: true },
			{ id: "b", title: "b", correct: false },
		],
	};
	const other: QuizStoredQuestion = {
		id: "q2",
		title: "q2",
		type: "one",
		answers: [
			{ id: "a", title: "a", correct: true },
			{ id: "b", title: "b", correct: false },
		],
	};

	const people = (pick: (i: number) => "a" | "b", withOther = true): ScoredAnswer[] =>
		Array.from({ length: 30 }, (_, i) => {
			const choice = pick(i);
			const otherOk = withOther ? i < 16 : undefined;
			return {
				id: i + 1,
				userMail: `u${i}`,
				createdAt: new Date(0),
				startedAt: null,
				timedOut: false,
				version: 0,
				attemptNo: 1,
				attemptsOf: 1,
				score: (choice === "a" ? 1 : 0) + (otherOk ? 1 : 0),
				successful: null,
				threshold: null,
				answers: [{ questionId: "q", answersIds: { [choice]: true } }],
				scored: withOther ? 2 : 1,
				scoredTotal: withOther ? 2 : 1,
				ok: withOther ? { q: choice === "a", q2: otherOk } : { q: choice === "a" },
				passed: false,
			};
		});

	const flagsOf = (pick: (i: number) => "a" | "b") => itemStats(people(pick), [question, other])[0].flags;

	it("drops weak when the item is easy", () => {
		expect(flagsOf(() => "a")).toEqual(["easy"]);
	});

	it("drops weak when the item is hard and orders key before hard", () => {
		expect(flagsOf(() => "b")).toEqual(["key", "hard"]);
	});

	it("keeps weak for a middling item that does not separate", () => {
		expect(flagsOf((i) => (i % 2 ? "a" : "b"))).toEqual(["weak"]);
	});

	it("splits tied rest scores proportionally and skips D when variance is zero or K <= 1", () => {
		const singleItem = itemStats(
			people((i) => (i < 10 ? "b" : "a"), false),
			[question],
		)[0];
		expect(singleItem.d).toBe(0);
		expect(singleItem.flags).toEqual([]);
		expect(singleItem.likelyKey).toBeUndefined();
		expect(singleItem.options.find((o) => o.answerId === "a")?.top).toBeCloseTo(20 / 30, 10);

		const zeroVariance = itemStats(
			people((i) => (i < 10 ? "b" : "a")).map((a) => ({ ...a, ok: { ...a.ok, q2: true } })),
			[question, other],
		)[0];
		expect(zeroVariance.d).toBe(0);
		expect(zeroVariance.flags).toEqual([]);
	});
});

describe("discriminationGrade", () => {
	it("grades discrimination by the weak and good thresholds", () => {
		expect(discriminationGrade(0.3)).toBe("good");
		expect(discriminationGrade(0.45)).toBe("good");
		expect(discriminationGrade(0.25)).toBe("medium");
		expect(discriminationGrade(0.2)).toBe("medium");
		expect(discriminationGrade(0.19)).toBe("weak");
		expect(discriminationGrade(-0.1)).toBe("weak");
	});
});
