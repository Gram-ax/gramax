import isOpenConflict from "@ext/git/core/GitConflict/logic/isOpenConflict";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";

const record = (over: Partial<ArticleConflictRecord> = {}): ArticleConflictRecord =>
	({
		base: null,
		incoming: null,
		incomingCommit: { authorEmail: "", authorName: "", oid: "oid", timestamp: 0 },
		mineFallback: null,
		operationId: "operation-1",
		path: "article.md",
		properties: [],
		unresolvedCount: 0,
		...over,
	}) as ArticleConflictRecord;

describe("whether a conflict record still asks the reader for anything", () => {
	test("blocks left in the body do", () => {
		expect(isOpenConflict(record({ unresolvedCount: 2 }))).toBe(true);
	});

	test("a settled record does not, so it can wait for publication without marking the article", () => {
		expect(isOpenConflict(record())).toBe(false);
	});

	test("a property both sides changed does, with a clean body", () => {
		expect(isOpenConflict(record({ properties: [{ key: "title" }] as never }))).toBe(true);
	});

	test("an article the repository deleted does, with nothing in the file to see it by", () => {
		const sides = {
			base: { oid: "base", path: "article.md" },
			mineFallback: { oid: "mine", path: "article.md" },
			incoming: null,
		} as never;

		expect(isOpenConflict(record(sides))).toBe(true);
	});

	test("an article deleted here does too", () => {
		const sides = {
			base: { oid: "base", path: "article.md" },
			mineFallback: null,
			incoming: { oid: "incoming", path: "article.md" },
		} as never;

		expect(isOpenConflict(record(sides))).toBe(true);
	});

	test("one the reader already let go does not", () => {
		expect(isOpenConflict(record({ deleteOnFinish: true, unresolvedCount: 3 }))).toBe(false);
	});
});
