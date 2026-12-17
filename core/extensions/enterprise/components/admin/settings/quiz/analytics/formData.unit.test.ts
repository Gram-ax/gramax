import type { QuizFormAnswerItem, QuizFormAnswers, QuizStoredQuestion } from "../types/QuizComponentTypes";
import { toFormData } from "./formData";

const questions: QuizStoredQuestion[] = [
	{ id: "q", type: "one", title: "q", answers: [{ id: "a", title: "a", correct: true }] },
];

const item = (
	id: number,
	userMail: string,
	createdAt: string,
	hash: string,
	attemptNo = 1,
	attemptsOf = 1,
): QuizFormAnswerItem => ({
	id,
	userMail,
	createdAt,
	hash,
	attemptNo,
	attemptsOf,
	score: 1,
	successful: true,
	threshold: null,
	answers: [],
});

const dto: QuizFormAnswers = {
	versions: [
		{
			hash: "v2",
			firstAnswerAt: "2026-09-10T10:00:00.000Z",
			latestAt: "2026-09-11T10:00:00.000Z",
			questions,
			settings: { mode: "survey" },
		},
		{
			hash: "v1",
			firstAnswerAt: "2026-09-01T10:00:00.000Z",
			latestAt: "2026-09-05T10:00:00.000Z",
			questions,
			settings: { mode: "test" },
		},
	],
	answers: [
		item(3, "a@x.ru", "2026-09-11T10:00:00.000Z", "v2", 3, 3),
		item(1, "a@x.ru", "2026-09-01T10:00:00.000Z", "v1", 1, 3),
		item(2, "b@x.ru", "2026-09-02T10:00:00.000Z", "v1"),
		item(4, "a@x.ru", "2026-09-05T10:00:00.000Z", "v1", 2, 3),
	],
};

describe("toFormData", () => {
	it("orders versions by latest answer and indexes them", () => {
		const data = toFormData(7, dto);
		expect(data.versions.map((v) => [v.index, v.hash])).toEqual([
			[0, "v1"],
			[1, "v2"],
		]);
		expect(data.versions[0].firstAnswerAt).toEqual(new Date("2026-09-01T10:00:00.000Z"));
		expect(data.latest.hash).toBe("v2");
		expect(data.articleId).toBe(7);
	});

	it("takes the attempt numbers from the server", () => {
		const data = toFormData(7, dto);
		expect(data.answers.map((a) => [a.id, a.attemptNo, a.attemptsOf, a.version])).toEqual([
			[1, 1, 3, 0],
			[2, 1, 1, 0],
			[4, 2, 3, 0],
			[3, 3, 3, 1],
		]);
	});

	it("takes the mode from the latest version and defaults to test", () => {
		expect(toFormData(1, dto).mode).toBe("survey");
		const noSettings = { ...dto, versions: [{ ...dto.versions[1], settings: null }], answers: [] };
		expect(toFormData(1, noSettings).mode).toBe("test");
	});

	it("keeps versions of an empty form and picks the last as latest", () => {
		const data = toFormData(1, { ...dto, answers: [] });
		expect(data.answers).toEqual([]);
		expect(data.latest.hash).toBe("v2");
	});

	it("rejects an answer of an unknown version", () => {
		expect(() =>
			toFormData(1, { ...dto, answers: [item(9, "z@x.ru", "2026-09-01T10:00:00.000Z", "nope")] }),
		).toThrow();
	});

	it("takes the version answered last as latest when an old form comes back (A, B, A)", () => {
		const aThenB: QuizFormAnswers = {
			versions: [
				{
					hash: "A",
					firstAnswerAt: "2026-09-01T10:00:00.000Z",
					latestAt: "2026-09-20T10:00:00.000Z",
					questions,
					settings: { mode: "survey" },
				},
				{
					hash: "B",
					firstAnswerAt: "2026-09-10T10:00:00.000Z",
					latestAt: "2026-09-15T10:00:00.000Z",
					questions,
					settings: { mode: "test" },
				},
			],
			answers: [],
		};
		const data = toFormData(1, aThenB);
		expect(data.latest.hash).toBe("A");
		expect(data.mode).toBe("survey");
		expect(data.versions.map((v) => v.hash)).toEqual(["B", "A"]);
	});

	it("carries the threshold of the answer row, none as null", () => {
		const data = toFormData(1, {
			...dto,
			answers: [
				{ ...item(1, "a@x.ru", "2026-09-01T10:00:00.000Z", "v1"), threshold: 4 },
				item(2, "b@x.ru", "2026-09-02T10:00:00.000Z", "v1"),
			],
		});
		expect(data.answers.map((a) => a.threshold)).toEqual([4, null]);
	});

	it("restores type and answer map of answers saved before question types", () => {
		const data = toFormData(7, {
			versions: [
				{
					hash: "old",
					firstAnswerAt: "2025-01-01T10:00:00.000Z",
					latestAt: "2025-01-01T10:00:00.000Z",
					questions: [
						{
							id: "q",
							title: "q",
							answers: [
								{ id: "a", title: "a", correct: true },
								{ id: "b", title: "b", correct: true },
							],
						},
					],
					settings: null,
				},
			],
			answers: [
				{
					...item(1, "a@x.ru", "2025-01-01T10:00:00.000Z", "old"),
					answers: [{ questionId: "q", answersIds: ["a"] }],
				},
			],
		});
		expect(data.latest.questions[0].type).toBe("many");
		expect(data.answers[0].answers).toEqual([{ questionId: "q", answersIds: { a: true } }]);
	});
});

it("normalizes legacy metadata and carries timed metadata from the DTO", () => {
	const legacy = item(1, "a", "2026-09-01T10:00:00Z", "v1");
	const timed = { ...legacy, id: 2, startedAt: "2026-09-01T09:59:00Z", timedOut: true };
	expect(
		toFormData(7, { ...dto, answers: [legacy, timed] }).answers.map(({ startedAt, timedOut }) => ({
			startedAt,
			timedOut,
		})),
	).toEqual([
		{ startedAt: null, timedOut: false },
		{ startedAt: new Date(timed.startedAt), timedOut: true },
	]);
});
