import { normalizeQuizTestData } from "./normalizeQuizTestData";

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
