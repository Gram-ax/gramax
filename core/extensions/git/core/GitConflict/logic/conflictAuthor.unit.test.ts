import conflictAuthor from "@ext/git/core/GitConflict/logic/conflictAuthor";
import type { IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";

const commit = (authorName: string): IncomingCommit => ({
	authorEmail: `${authorName}@example.org`,
	authorName,
	oid: authorName,
	timestamp: 1,
});

describe("whose change the reader is asked about", () => {
	test("is the one that changed this path, not the tip of what was pulled", () => {
		const record = { incomingChange: commit("anna"), incomingCommit: commit("boris") };

		expect(conflictAuthor(record)?.authorName).toBe("anna");
	});

	// Records written before the range was walked per path carry the tip and nothing else.
	test("falls back to the tip when the path has no commit of its own", () => {
		expect(conflictAuthor({ incomingCommit: commit("boris") })?.authorName).toBe("boris");
	});

	test("is nothing at all when there is no record", () => {
		expect(conflictAuthor(undefined)).toBeNull();
		expect(conflictAuthor(null)).toBeNull();
	});
});
