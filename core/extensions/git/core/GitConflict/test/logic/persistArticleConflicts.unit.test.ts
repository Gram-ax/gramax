import type { GitMergeResultArticleConflict } from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import persistArticleConflicts from "../../logic/persistArticleConflicts";

test("persists semantic conflict sides only after the caller accepts the operation", async () => {
	const apply = jest.fn();
	const manifest = { apply } as unknown as ConflictManifestProvider;
	const file: GitMergeResultArticleConflict = {
		base: { oid: "base-blob", path: "article.md" },
		content: "markers",
		incoming: { oid: "incoming-blob", path: "article.md" },
		incomingCommit: {
			authorEmail: "author@example.com",
			authorName: "Author",
			oid: "incoming-commit",
			timestamp: 1,
		},
		mineFallback: { oid: "mine-blob", path: "article.md" },
		path: "article.md",
		status: GitMergeStatus.BothModified,
		unresolvedCount: 3,
	};

	await expect(persistArticleConflicts([file], manifest)).resolves.toBe(true);

	expect(apply).toHaveBeenCalledTimes(1);
	expect(apply).toHaveBeenCalledWith({
		upsert: [
			{
				base: file.base,
				incoming: file.incoming,
				incomingCommit: file.incomingCommit,
				mineFallback: file.mineFallback,
				operationId: "incoming-commit:article.md",
				path: "article.md",
				// A record is born with nothing in dispute: the ingest decides the properties afterwards.
				properties: [],
				unresolvedCount: 3,
			},
		],
	});
});

test("persists every valid conflict in one atomic batch", async () => {
	const apply = jest.fn();
	const manifest = { apply } as unknown as ConflictManifestProvider;
	const first = {
		base: { oid: "base-1", path: "first.md" },
		content: "first markers",
		incoming: { oid: "incoming-1", path: "first.md" },
		incomingCommit: { authorEmail: "a@example.com", authorName: "A", oid: "commit-1", timestamp: 1 },
		mineFallback: { oid: "mine-1", path: "first.md" },
		path: "first.md",
		status: GitMergeStatus.BothModified,
		unresolvedCount: 1,
	} satisfies GitMergeResultArticleConflict;
	const second = {
		...first,
		path: "second.md",
		incomingCommit: { ...first.incomingCommit, oid: "commit-2" },
	} satisfies GitMergeResultArticleConflict;

	await persistArticleConflicts([first, second], manifest);

	expect(apply).toHaveBeenCalledTimes(1);
	expect(apply).toHaveBeenCalledWith({
		upsert: [
			expect.objectContaining({ operationId: "commit-1:first.md", path: "first.md" }),
			expect.objectContaining({ operationId: "commit-2:second.md", path: "second.md" }),
		],
	});
});

test("does not partially persist a batch containing an invalid conflict", async () => {
	const apply = jest.fn();
	const manifest = { apply } as unknown as ConflictManifestProvider;
	const valid = {
		base: { oid: "base", path: "valid.md" },
		content: "markers",
		incoming: { oid: "incoming", path: "valid.md" },
		incomingCommit: { authorEmail: "a@example.com", authorName: "A", oid: "commit", timestamp: 1 },
		mineFallback: { oid: "mine", path: "valid.md" },
		path: "valid.md",
		status: GitMergeStatus.BothModified,
		unresolvedCount: 1,
	} satisfies GitMergeResultArticleConflict;
	const invalid = {
		...valid,
		incomingCommit: undefined,
		path: "invalid.md",
	} as unknown as GitMergeResultArticleConflict;

	await expect(persistArticleConflicts([valid, invalid], manifest)).resolves.toBe(false);

	expect(apply).not.toHaveBeenCalled();
});

test("does nothing without a manifest or conflicts", async () => {
	const apply = jest.fn();
	await expect(persistArticleConflicts([], { apply } as unknown as ConflictManifestProvider)).resolves.toBe(true);
	await expect(persistArticleConflicts([], null)).resolves.toBe(true);
	await expect(
		persistArticleConflicts(
			[
				{
					base: null,
					content: "markers",
					incoming: null,
					incomingCommit: { authorEmail: "a@example.com", authorName: "A", oid: "commit", timestamp: 1 },
					mineFallback: null,
					path: "article.md",
					status: GitMergeStatus.BothModified,
					unresolvedCount: 1,
				},
			],
			null,
		),
	).resolves.toBe(false);

	expect(apply).not.toHaveBeenCalled();
});
