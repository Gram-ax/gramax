import type { QuizFormSummary } from "../types/QuizComponentTypes";
import { versionNumberOf, versionNumbers } from "./versionNumbers";

const version = (hash: string, firstAnswerAt: string) => ({
	hash,
	firstAnswerAt,
	latestAt: firstAnswerAt,
	technicalVersions: 1,
	questionsCount: 1,
	answers: 1,
	participants: 1,
	lastAnswerAt: null,
});

const form = (articleId: number, versions: QuizFormSummary["versions"]): QuizFormSummary => ({
	articleId,
	title: "t",
	catalogName: null,
	articlePath: null,
	mode: "test",
	questionsCount: 1,
	answers: 1,
	participants: 1,
	lastAnswerAt: null,
	versions,
});

describe("versionNumbers", () => {
	it("numbers the versions of every form by the date of the latest answer", () => {
		const numbers = versionNumbers([
			form(1, [version("new", "2026-10-03"), version("old", "2026-09-01")]),
			form(2, [version("only", "2026-09-15")]),
		]);
		expect(versionNumberOf(numbers, 1, "old")).toBe(1);
		expect(versionNumberOf(numbers, 1, "new")).toBe(2);
		expect(versionNumberOf(numbers, 2, "only")).toBe(1);
	});

	it("returns null for a version the forms list does not know", () => {
		expect(versionNumberOf(versionNumbers([]), 1, "x")).toBeNull();
	});
});
