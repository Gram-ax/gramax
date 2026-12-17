// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import type { QuizTest } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { resultLabel } from "./resultLabel";

jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));

const row = (patch: Partial<QuizTest>): QuizTest => ({
	id: 1,
	started_at: null,
	timed_out: false,
	test_id: 1,
	test_title: "Test",
	score: 12,
	successful: true,
	questions_count: 20,
	scored_count: 15,
	questions_hash: "h",
	article_id: 1,
	test_mode: "test",
	user_mail: "a@b.c",
	test_version: "1",
	test_version_date: "2026-01-01",
	created_at: new Date(),
	...patch,
});

describe("resultLabel", () => {
	it("shows passed test with score out of scored questions", () => {
		expect(resultLabel(row({}))).toEqual({
			text: "enterprise.admin.passed",
			score: "enterprise.admin.quiz.users-test-table.result.score",
		});
	});

	it("shows failed test", () => {
		expect(resultLabel(row({ successful: false })).text).toBe("enterprise.admin.failed");
	});

	it("shows a dash for a survey", () => {
		expect(resultLabel(row({ test_mode: "survey", successful: null }))).toEqual({ text: "—" });
	});

	it("treats a missing mode as a test", () => {
		expect(resultLabel(row({ test_mode: null })).text).toBe("enterprise.admin.passed");
	});

	it("shows a dash for a test without scored questions", () => {
		expect(resultLabel(row({ successful: null, scored_count: 0 }))).toEqual({ text: "—" });
	});
});

it.each([true, false, null])("timeout takes precedence over successful=%s and retains score", (successful) => {
	expect(resultLabel(row({ timed_out: true, successful }))).toEqual({
		text: "enterprise.admin.quiz.timed-out",
		score: "enterprise.admin.quiz.users-test-table.result.score",
	});
});

it("does not invent a score for a timeout with no stored score", () => {
	expect(resultLabel(row({ timed_out: true, score: null }))).toEqual({ text: "enterprise.admin.quiz.timed-out" });
});
