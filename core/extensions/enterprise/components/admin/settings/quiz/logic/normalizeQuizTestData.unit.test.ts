import { normalizeQuizAttemptData, normalizeQuizTestData } from "./normalizeQuizTestData";

describe("normalizeQuizTestData", () => {
	it("restores type and answer map for tests saved before question types", () => {
		const data = normalizeQuizTestData({
			answers: [
				{ questionId: "month", answersIds: ["jan"] },
				{ questionId: "color", answersIds: ["red", "grey"] },
			],
			questions: [
				{
					id: "month",
					title: "Month",
					answers: [
						{ id: "jan", title: "Jan", correct: true },
						{ id: "feb", title: "Feb", correct: false },
					],
				},
				{
					id: "color",
					title: "Color",
					answers: [
						{ id: "red", title: "Red", correct: false },
						{ id: "grey", title: "Grey", correct: true },
						{ id: "brown", title: "Brown", correct: true },
					],
				},
			],
		});

		expect(data.questions.map((question) => question.type)).toEqual(["one", "many"]);
		expect(data.answers).toEqual([
			{ questionId: "month", answersIds: { jan: true } },
			{ questionId: "color", answersIds: { red: true, grey: true } },
		]);
	});

	it("keeps current data as is", () => {
		const raw = {
			answers: [
				{ questionId: "rate", answersIds: { good: true } },
				{ questionId: "note", answersIds: { text: "More meetups" } },
			],
			questions: [
				{
					id: "rate",
					title: "Rate",
					type: "many" as const,
					answers: [{ id: "good", title: "Good", correct: true }],
				},
				{
					id: "note",
					title: "Note",
					type: "text" as const,
					answers: [{ id: "text", title: "", correct: null }],
				},
			],
		};

		expect(normalizeQuizTestData(raw)).toEqual(raw);
	});
});

it("normalizes standalone completion metadata including legacy missing fields", () => {
	const raw = {
		questions: [],
		answers: [],
		created_at: "2026-11-01T10:02:00Z",
		started_at: "2026-11-01T10:00:00Z",
		timed_out: true,
		successful: true,
		score: 1,
	};
	expect(normalizeQuizAttemptData(raw)).toMatchObject({
		createdAt: new Date(raw.created_at),
		startedAt: new Date(raw.started_at),
		timedOut: true,
		successful: true,
		score: 1,
	});
	expect(normalizeQuizAttemptData({ questions: [], answers: [] })).toMatchObject({
		createdAt: null,
		startedAt: null,
		timedOut: false,
		successful: null,
		score: null,
	});
});
