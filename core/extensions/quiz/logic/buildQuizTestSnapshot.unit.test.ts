/** @jest-environment node */
import type { Article } from "@core/FileStructue/Article/Article";
import type { Question } from "@ext/markdown/elements/question/types";
import { buildQuizTestSnapshot } from "./buildQuizTestSnapshot";

const article = {
	ref: { path: { value: "docs/quiz.md" } },
	getTitle: () => "Quiz",
} as unknown as Article;

const question = {
	id: "q1",
	type: "choice",
	required: true,
	multiple: false,
	showIf: undefined,
	title: "Pick",
	answers: {
		a1: { id: "a1", title: "Yes", correct: true, type: "text" },
	},
} as unknown as Question;

const questions = new Map<string, Question>([["q1", question]]);

describe("The snapshot of a quiz test", () => {
	test("pins the configured time and attempt limits with the retake policy", () => {
		const settings = { canRetake: true, timeLimit: 20, maxAttempts: 3 };
		expect(buildQuizTestSnapshot(article, "docs", questions, settings).settings).toEqual({
			canRetake: true,
			timeLimit: 20,
			maxAttempts: 3,
		});
	});

	test("does not add limits to snapshots of existing unrestricted forms", () => {
		expect(
			JSON.parse(JSON.stringify(buildQuizTestSnapshot(article, "docs", questions, undefined).settings)),
		).toEqual({
			canRetake: false,
		});
	});

	test("is deeply equal for two builds of the same article", () => {
		const settings = { mode: "test" as const, canRetake: true };

		expect(buildQuizTestSnapshot(article, "docs", questions, settings)).toEqual(
			buildQuizTestSnapshot(article, "docs", questions, settings),
		);
	});

	test("writes an explicit canRetake false when retake is off or the settings are absent", () => {
		expect(buildQuizTestSnapshot(article, "docs", questions, undefined).settings.canRetake).toBe(false);
		expect(buildQuizTestSnapshot(article, "docs", questions, { mode: "test" }).settings.canRetake).toBe(false);
		expect(buildQuizTestSnapshot(article, "docs", questions, { canRetake: false }).settings.canRetake).toBe(false);
	});

	test("carries the catalog, the article path and canRetake", () => {
		const snapshot = buildQuizTestSnapshot(article, "docs", questions, { canRetake: true });

		expect(snapshot.catalogName).toBe("docs");
		expect(snapshot.articlePath).toBe("docs/quiz.md");
		expect(snapshot.settings.canRetake).toBe(true);
		expect(snapshot.title).toBe("Quiz");
		expect(snapshot.questionsCount).toBe(1);
	});

	test("keeps the stored question shape and key order", () => {
		const [stored] = buildQuizTestSnapshot(article, "docs", questions, undefined).questions;

		expect(Object.keys(stored)).toEqual(["id", "type", "required", "multiple", "showIf", "title", "answers"]);
		expect(Object.keys(stored.answers[0])).toEqual([
			"id",
			"title",
			"correct",
			"showIf",
			"correctPosition",
			"correctColumn",
			"type",
			"label",
			"format",
			"required",
		]);
	});

	test("pins the whole stored object of a fully populated question", () => {
		const full = {
			id: "q1",
			type: "number",
			required: true,
			multiple: true,
			showIf: ["q0:a0"],
			title: "How many",
			placeholder: "ph",
			initial: 3,
			correctValue: 5,
			tolerance: 1,
			correctMax: 9,
			minLabel: "low",
			maxLabel: "high",
			shuffle: true,
			unknownField: "dropped",
			answers: {
				a1: {
					id: "a1",
					title: "Cell",
					correct: true,
					showIf: ["q0:a0"],
					correctPosition: 2,
					correctColumn: "c1",
					type: "text",
					label: "Name",
					format: "email",
					required: true,
					extra: "dropped",
				},
			},
		} as unknown as Question;

		const snapshot = buildQuizTestSnapshot(article, "docs", new Map([["q1", full]]), {
			mode: "test",
			recipients: { emails: ["a@x.ru"] },
			countOfCorrectAnswers: 3,
			canRetake: false,
		});

		expect(snapshot).toStrictEqual({
			articleId: expect.anything(),
			catalogName: "docs",
			articlePath: "docs/quiz.md",
			questionsCount: 1,
			title: "Quiz",
			questions: [
				{
					id: "q1",
					type: "number",
					required: true,
					multiple: true,
					showIf: ["q0:a0"],
					title: "How many",
					placeholder: "ph",
					initial: 3,
					correctValue: 5,
					tolerance: 1,
					correctMax: 9,
					minLabel: "low",
					maxLabel: "high",
					shuffle: true,
					answers: [
						{
							id: "a1",
							title: "Cell",
							correct: true,
							showIf: ["q0:a0"],
							correctPosition: 2,
							correctColumn: "c1",
							type: "text",
							label: "Name",
							format: "email",
							required: true,
						},
					],
				},
			],
			settings: { mode: "test", recipients: { emails: ["a@x.ru"] }, countOfCorrectAnswers: 3, canRetake: false },
		});
	});
});
