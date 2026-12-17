import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { makeBackend } from "@core/FileStructue/backend/testBackends";
import FileStructure from "@core/FileStructue/FileStructure";
import { getQuizMode } from "@ext/quiz/models/quizMode";
import { quizSettingsSchema } from "@ext/quiz/models/quizSettingsSchema";
import type { QuizSettings } from "@ext/quiz/models/types";

const fp = MountFileProvider.fromDefault(new Path(__dirname));
const fs = new FileStructure(fp, false, [], makeBackend("js", fp));

const save = (raw: string) => {
	const { props, content } = fs.parseMarkdown(raw);
	return fs.serialize({ props: { ...props, quiz: quizSettingsSchema.parse(props.quiz) }, content });
};

describe("quiz settings in frontmatter", () => {
	test("survey mode and recipients survive a save and a re-read", () => {
		const quiz: QuizSettings = {
			mode: "survey",
			canRetake: true,
			recipients: {
				groups: ["hr-moscow"],
				users: ["ivanov@rshb.ru"],
				emails: ["support@rshb.ru"],
				userQuestionId: "q-responsible",
			},
		};

		const raw = fs.serialize({ props: { title: "Заявка", quiz: quizSettingsSchema.parse(quiz) }, content: "body" });

		expect(fs.parseMarkdown(raw).props.quiz).toEqual(quiz);
		expect(save(raw)).toBe(raw);
	});

	test("an article without quiz.mode is a test and its frontmatter is unchanged after save", () => {
		const raw =
			"---\ntitle: Тест\nquiz:\n  showAnswers: true\n  canRetake: true\n  countOfCorrectAnswers: 2\n---\n\nbody\n";

		expect(getQuizMode(fs.parseMarkdown(raw).props.quiz)).toBe("test");
		expect(save(raw)).toBe(raw);
	});
});

describe("quizSettingsSchema", () => {
	test("round-trips configured time and attempt limits through frontmatter", () => {
		const quiz = { canRetake: true, maxAttempts: 3, timeLimit: 20 };
		expect(quizSettingsSchema.parse(quiz)).toEqual(quiz);
		const raw = fs.serialize({ props: { title: "Quiz", quiz: quizSettingsSchema.parse(quiz) }, content: "body" });
		expect(fs.parseMarkdown(save(raw)).props.quiz).toEqual(quiz);
	});

	test("omits empty limits and removes limits that do not apply", () => {
		expect(quizSettingsSchema.parse({ timeLimit: undefined, maxAttempts: undefined })).toBeUndefined();
		expect(quizSettingsSchema.parse({ timeLimit: null, maxAttempts: null })).toBeUndefined();
		expect(quizSettingsSchema.parse({ timeLimit: "", maxAttempts: "" })).toBeUndefined();
		expect(quizSettingsSchema.parse({ mode: "survey", timeLimit: 20 })).toEqual({ mode: "survey" });
		expect(quizSettingsSchema.parse({ maxAttempts: 3 })).toBeUndefined();
		expect(quizSettingsSchema.parse({ canRetake: false, maxAttempts: 3 })).toBeUndefined();
		expect(quizSettingsSchema.parse({ mode: "survey", canRetake: true, maxAttempts: 2, timeLimit: 20 })).toEqual({
			mode: "survey",
			canRetake: true,
			maxAttempts: 2,
		});
	});

	test.each([0, -1, 1.5])("rejects invalid time limit %p on its own field", (timeLimit) => {
		const result = quizSettingsSchema.safeParse({ timeLimit });
		expect(result.success).toBe(false);
		expect(result.error?.issues[0].path).toEqual(["timeLimit"]);
	});

	test.each([0, -1, 1, 2.5])("rejects invalid attempt limit %p on its own field", (maxAttempts) => {
		const result = quizSettingsSchema.safeParse({ canRetake: true, maxAttempts });
		expect(result.success).toBe(false);
		expect(result.error?.issues[0].path).toEqual(["maxAttempts"]);
	});

	test("drops the default test mode", () => {
		expect(quizSettingsSchema.parse({ mode: "test", canRetake: true })).toEqual({ canRetake: true });
		expect(quizSettingsSchema.parse({ mode: "test" })).toBeUndefined();
	});

	test("drops empty recipients and empty lists", () => {
		expect(
			quizSettingsSchema.parse({
				mode: "survey",
				recipients: { groups: [], users: [], emails: [], userQuestionId: "" },
			}),
		).toEqual({ mode: "survey" });
		expect(quizSettingsSchema.parse({ mode: "survey", recipients: { groups: [], emails: ["a@rshb.ru"] } })).toEqual(
			{ mode: "survey", recipients: { emails: ["a@rshb.ru"] } },
		);
	});

	test("a survey keeps no test-only settings, recipients are kept in both modes", () => {
		expect(
			quizSettingsSchema.parse({ mode: "survey", showAnswers: true, countOfCorrectAnswers: 3, canRetake: true }),
		).toEqual({ mode: "survey", canRetake: true });
		expect(quizSettingsSchema.parse({ mode: "test", recipients: { emails: ["a@rshb.ru"] } })).toEqual({
			recipients: { emails: ["a@rshb.ru"] },
		});
	});

	test("rejects invalid addresses on the emails field", () => {
		const result = quizSettingsSchema.safeParse({
			mode: "survey",
			recipients: { emails: ["a@rshb.ru", "not-an-email"] },
		});

		expect(result.success).toBe(false);
		expect(result.error?.issues[0].path).toEqual(["recipients", "emails"]);
		expect(result.error?.issues[0].message).toContain("not-an-email");
	});

	test("keeps shuffled questions in a test and in a survey", () => {
		expect(quizSettingsSchema.parse({ shuffleQuestions: true })).toEqual({ shuffleQuestions: true });
		expect(quizSettingsSchema.parse({ mode: "survey", shuffleQuestions: true })).toEqual({
			mode: "survey",
			shuffleQuestions: true,
		});
		expect(quizSettingsSchema.parse({ shuffleQuestions: false })).toBeUndefined();
	});

	test.each([null, undefined, "test"])("saves the test type when mode is %p", (mode) => {
		const result = quizSettingsSchema.safeParse({ mode, canRetake: true, showAnswers: null });

		expect(result.success).toBe(true);
		expect(result.data).toEqual({ canRetake: true });
		expect(getQuizMode(result.data)).toBe("test");
	});

	test("keeps the survey type", () => {
		expect(quizSettingsSchema.parse({ mode: "survey" })).toEqual({ mode: "survey" });
	});

	test("rejects an unknown mode", () => {
		expect(quizSettingsSchema.safeParse({ mode: "exam" }).success).toBe(false);
	});
});
