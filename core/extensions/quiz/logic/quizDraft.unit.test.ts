import {
	getQuestionsSignature,
	getQuizDraftKey,
	getResultFingerprint,
	parseQuizDraft,
	readQuizDraft,
	removeLegacyQuestionsStorage,
	removeQuizDraft,
	serializeQuizDraft,
	writeQuizDraft,
} from "./quizDraft";

const questions = [
	{ id: "q1", type: "one", answers: { a: 1, b: 2 } },
	{ id: "q2", type: "text", answers: { t: 1 } },
];
const signature = getQuestionsSignature(questions);
const draft = { retake: true, previousResult: "abc", answers: { q1: { a: true } } };

describe("quiz draft key", () => {
	const scope = { workspace: "/ws", catalog: "cat", path: "docs/test.md", email: "Reader@Test.com" };

	test("differs per workspace, catalog, article and reader, and ignores the email case", () => {
		const key = getQuizDraftKey(scope);
		expect(getQuizDraftKey({ ...scope, email: "reader@test.com" })).toBe(key);
		for (const changed of [{ workspace: "/other" }, { catalog: "x" }, { path: "docs/b.md" }, { email: "a@b.c" }]) {
			expect(getQuizDraftKey({ ...scope, ...changed })).not.toBe(key);
		}
	});
});

describe("questions signature", () => {
	test("changes with ids, types, multiplicity, answers and order", () => {
		const variants = [
			[questions[1], questions[0]],
			[{ ...questions[0], id: "q9" }, questions[1]],
			[{ ...questions[0], type: "many" }, questions[1]],
			[{ ...questions[0], multiple: true }, questions[1]],
			[{ ...questions[0], answers: { a: 1 } }, questions[1]],
		];
		for (const variant of variants) expect(getQuestionsSignature(variant)).not.toBe(signature);
		expect(getQuestionsSignature(questions.map((question) => ({ ...question })))).toBe(signature);
	});
});

describe("quiz draft parsing", () => {
	test("round-trips a draft", () => {
		expect(parseQuizDraft(serializeQuizDraft(signature, draft), signature)).toEqual(draft);
	});

	test("rejects another quiz definition, malformed json and wrong shapes", () => {
		const raw = serializeQuizDraft(signature, draft);
		expect(parseQuizDraft(raw, "other")).toBeNull();
		expect(parseQuizDraft("{oops", signature)).toBeNull();
		expect(parseQuizDraft(null, signature)).toBeNull();
		expect(
			parseQuizDraft(
				JSON.stringify({ version: 2, previousResult: null, signature, retake: "yes", answers: {} }),
				signature,
			),
		).toBeNull();
		expect(
			parseQuizDraft(
				JSON.stringify({ version: 2, previousResult: null, signature, retake: false, answers: [] }),
				signature,
			),
		).toBeNull();
		expect(
			parseQuizDraft(JSON.stringify({ version: 1, signature, retake: false, answers: {} }), signature),
		).toBeNull();
		expect(
			parseQuizDraft(
				JSON.stringify({ version: 2, signature, retake: true, previousResult: 5, answers: {} }),
				signature,
			),
		).toBeNull();
	});
});

describe("result fingerprint", () => {
	test("is stable and changes with the answers or the score", () => {
		const a = getResultFingerprint({ q1: { a: true }, q2: { t: "x" } }, 2);
		expect(getResultFingerprint({ q2: { t: "x" }, q1: { a: true } }, 2)).toBe(a);
		expect(getResultFingerprint({ q1: { b: true }, q2: { t: "x" } }, 2)).not.toBe(a);
		expect(getResultFingerprint({ q1: { a: true }, q2: { t: "x" } }, 1)).not.toBe(a);
	});
});

describe("quiz draft storage", () => {
	beforeEach(() => window.localStorage.clear());

	test("reads back what was written and removes it", () => {
		writeQuizDraft("k", signature, draft);
		expect(readQuizDraft("k", signature)).toEqual(draft);
		removeQuizDraft("k");
		expect(readQuizDraft("k", signature)).toBeNull();
	});

	test("removes the legacy per-path answers key", () => {
		window.localStorage.setItem("local-questions-storage", "{}");
		removeLegacyQuestionsStorage();
		expect(window.localStorage.getItem("local-questions-storage")).toBeNull();
	});

	test("drops a draft of a changed quiz on read", () => {
		writeQuizDraft("k", signature, draft);
		expect(readQuizDraft("k", "changed")).toBeNull();
		expect(window.localStorage.getItem("k")).toBeNull();
	});

	test("survives a storage that throws", () => {
		const broken = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new Error("quota");
		});
		const blocked = jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
			throw new Error("denied");
		});
		expect(() => writeQuizDraft("k", signature, draft)).not.toThrow();
		expect(readQuizDraft("k", signature)).toBeNull();
		broken.mockRestore();
		blocked.mockRestore();
	});
});
