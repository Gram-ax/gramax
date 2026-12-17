/** @jest-environment node */
import type { Article } from "@core/FileStructue/Article/Article";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type { Question } from "@ext/markdown/elements/question/types";
import { ensureQuizTestSnapshot } from "./ensureQuizTestSnapshot";
import { getTestId } from "./getIds";

const article = { ref: { path: { value: "a.md" } }, getTitle: () => "Quiz" } as Article;
const gvc = { getHeadCommit: async () => ({ toString: () => "full-head-123" }) } as GitVersionControl;
const question: Question = {
	id: "q",
	title: "Q",
	type: "one",
	answers: { a: { id: "a", title: "A", type: "radio", correct: true } },
};
const questions = new Map([["q", question]]);

describe("ensureQuizTestSnapshot", () => {
	test("never uses an old first-registered HEAD identity for modern settings", async () => {
		const add = jest.fn().mockResolvedValue(true);
		const exists = jest.fn().mockResolvedValue(true);
		const id = await ensureQuizTestSnapshot({
			article,
			catalogName: "cat",
			gvc,
			questions,
			settings: { timeLimit: 1 },
			supportsAttempts: true,
			add,
			exists,
		});
		expect(id).not.toBe(await getTestId(article, "cat", gvc));
		expect(Number.isSafeInteger(id)).toBe(true);
		expect(exists).not.toHaveBeenCalled();
		expect(add).toHaveBeenCalledWith(
			expect.objectContaining({ id, settings: expect.objectContaining({ timeLimit: 1 }) }),
		);
	});
	test("canonical content is stable, settings and HEAD changes have distinct identities", async () => {
		const add = jest.fn().mockResolvedValue(true);
		const base = { article, catalogName: "cat", gvc, questions, supportsAttempts: true, add, exists: jest.fn() };
		const id = await ensureQuizTestSnapshot({
			...base,
			settings: { timeLimit: 1, maxAttempts: 2, canRetake: true },
		});
		expect(
			await ensureQuizTestSnapshot({ ...base, settings: { canRetake: true, maxAttempts: 2, timeLimit: 1 } }),
		).toBe(id);
		expect(await ensureQuizTestSnapshot({ ...base, settings: { timeLimit: 2 } })).not.toBe(id);
		expect(
			await ensureQuizTestSnapshot({
				...base,
				gvc: { getHeadCommit: async () => ({ toString: () => "other-head" }) } as GitVersionControl,
				settings: { timeLimit: 1 },
			}),
		).not.toBe(id);
	});
	test("old unrestricted GES keeps legacy technical identity and does not rewrite existing rows", async () => {
		const add = jest.fn();
		const id = await ensureQuizTestSnapshot({
			article,
			catalogName: "cat",
			gvc,
			questions,
			settings: {},
			supportsAttempts: false,
			add,
			exists: jest.fn().mockResolvedValue(true),
		});
		expect(id).toBe(await getTestId(article, "cat", gvc));
		expect(add).not.toHaveBeenCalled();
	});
	test("old GES cannot register a restricted snapshot", async () => {
		const add = jest.fn();
		await expect(
			ensureQuizTestSnapshot({
				article,
				catalogName: "cat",
				gvc,
				questions,
				settings: { maxAttempts: 2 },
				supportsAttempts: false,
				add,
				exists: jest.fn(),
			}),
		).rejects.toMatchObject({ code: "unsupported" });
		expect(add).not.toHaveBeenCalled();
	});
});
