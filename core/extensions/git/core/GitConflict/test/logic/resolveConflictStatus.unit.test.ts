import Path from "@core/FileProvider/Path/Path";
import resolveConflictStatus from "@ext/git/core/GitConflict/logic/resolveConflictStatus";
import type { ArticleConflictRecord, PendingConflictOperation } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type { GitStatus } from "@ext/git/core/GitWatcher/model/GitStatus";
import type Repository from "@ext/git/core/Repository/Repository";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const MARKED = "<<<<<<< HEAD\nmine\n=======\nincoming\n>>>>>>> theirs\n";

const repo = (content: string) =>
	({
		path: new Path("catalog"),
		fileProvider: { read: async () => content },
	}) as unknown as Repository;

const record = (over: Partial<ArticleConflictRecord> = {}): ArticleConflictRecord =>
	({ path: "article.md", unresolvedCount: 1, properties: [], ...over }) as ArticleConflictRecord;

const of = (files: Record<string, ArticleConflictRecord>, kind?: PendingConflictOperation["kind"]) => ({
	files,
	operations: kind ? { "operation-1": { kind } as PendingConflictOperation } : {},
});

const change = (status = FileStatus.conflict, path = "article.md"): GitStatus => ({ path: new Path(path), status });

describe("what the reader is told about a conflicted path", () => {
	test("a tracked article with work left in it is conflicted", async () => {
		const status = await resolveConflictStatus(repo(MARKED), of({ "article.md": record() }), change());

		expect(status).toBe(FileStatus.conflict);
	});

	test("a dispute that lives outside the text keeps the article conflicted with a clean body", async () => {
		const tracked = { "article.md": record({ unresolvedCount: 0, properties: [{ key: "title" }] as never }) };

		expect(await resolveConflictStatus(repo("settled\n"), of(tracked), change())).toBe(FileStatus.conflict);
	});

	test("a tracked article with nothing left is only modified, although git holds it unmerged", async () => {
		const tracked = { "article.md": record({ unresolvedCount: 0 }) };

		expect(await resolveConflictStatus(repo(""), of(tracked), change())).toBe(FileStatus.modified);
	});

	test("a tracked article a dispute came back to is conflicted again", async () => {
		const tracked = { "article.md": record({ unresolvedCount: 2 }) };

		expect(await resolveConflictStatus(repo(MARKED), of(tracked), change(FileStatus.modified))).toBe(
			FileStatus.conflict,
		);
	});

	test("an untracked article is judged by its own markers", async () => {
		expect(await resolveConflictStatus(repo(MARKED), of({}), change())).toBe(FileStatus.conflict);
		expect(await resolveConflictStatus(repo("settled\n"), of({}), change())).toBe(FileStatus.modified);
	});

	test("a tracked article another editor put markers back into is conflicted again", async () => {
		const tracked = { "article.md": record({ unresolvedCount: 0 }) };

		expect(await resolveConflictStatus(repo(MARKED), of(tracked), change(FileStatus.modified))).toBe(
			FileStatus.conflict,
		);
	});

	test("a tracked article settled outside Gramax stops being conflicted", async () => {
		const tracked = { "article.md": record({ unresolvedCount: 1 }) };

		expect(await resolveConflictStatus(repo("settled by hand\n"), of(tracked), change())).toBe(FileStatus.modified);
	});

	test("a conflicted file that is not an article is left to git", async () => {
		expect(await resolveConflictStatus(repo("binary"), of({}), change(FileStatus.conflict, "logo.png"))).toBe(
			FileStatus.conflict,
		);
	});

	// Git keeps the old path and the place not taken unmerged until the operation is finished; the move
	// itself is answered, so they read as what they are: gone, or a file that went with the folder.
	test("the paths a decided move touched read as deleted or added, not as conflicts", async () => {
		const moved = record({
			path: "theirs/guide/start.md",
			placement: {
				companions: [{ from: "guide/pic.png", incoming: "theirs/guide/pic.png", mine: "mine/guide/pic.png" }],
				decided: "incoming",
				from: "guide/start.md",
				group: "g",
				incoming: "theirs/guide/start.md",
				mine: "mine/guide/start.md",
			},
			unresolvedCount: 0,
		});
		const tracked = { "theirs/guide/start.md": moved };
		const on = (onDisk: string[]) =>
			({
				fileProvider: { exists: async (path: Path) => onDisk.includes(path.value), read: async () => "" },
				path: new Path("catalog"),
			}) as unknown as Repository;
		const disk = on(["catalog/theirs/guide/pic.png"]);

		expect(await resolveConflictStatus(disk, of(tracked), change(FileStatus.conflict, "mine/guide/start.md"))).toBe(
			FileStatus.delete,
		);
		expect(await resolveConflictStatus(disk, of(tracked), change(FileStatus.conflict, "guide/start.md"))).toBe(
			FileStatus.delete,
		);
		expect(
			await resolveConflictStatus(disk, of(tracked), change(FileStatus.conflict, "theirs/guide/pic.png")),
		).toBe(FileStatus.new);
	});

	// Answered with the repository's own text, git still holds it unmerged: it is no change to publish.
	test("an answered article that matches the last commit is not a change at all", async () => {
		const tracked = { "article.md": record({ unresolvedCount: 0 }) };
		const atHead = (head: string) =>
			({
				fileProvider: { read: async () => "settled\n" },
				gvc: { showLastCommitContent: async () => head },
				path: new Path("catalog"),
			}) as unknown as Repository;

		expect(await resolveConflictStatus(atHead("settled\n"), of(tracked), change())).toBe(FileStatus.current);
		expect(await resolveConflictStatus(atHead("other\n"), of(tracked), change())).toBe(FileStatus.modified);
	});

	test("an answered article of a merge stays a change: publishing it is what commits the merge", async () => {
		const tracked = { "article.md": record({ operationId: "operation-1", unresolvedCount: 0 }) };
		const atHead = {
			fileProvider: { read: async () => "settled\n" },
			gvc: { showLastCommitContent: async () => "settled\n" },
			path: new Path("catalog"),
		} as unknown as Repository;

		expect(await resolveConflictStatus(atHead, of(tracked, "merge"), change())).toBe(FileStatus.modified);
		expect(await resolveConflictStatus(atHead, of(tracked, "stash"), change())).toBe(FileStatus.current);
	});

	test("keeps a path in stateConflicts conflicted even without markers or markdown extension", async () => {
		const stateConflicts = new Set(["article.md", "logo.png"]);

		expect(
			await resolveConflictStatus(
				repo("plain\n"),
				of({}),
				change(FileStatus.modified, "article.md"),
				stateConflicts,
			),
		).toBe(FileStatus.conflict);
		expect(
			await resolveConflictStatus(
				repo("binary"),
				of({}),
				change(FileStatus.modified, "logo.png"),
				stateConflicts,
			),
		).toBe(FileStatus.conflict);
	});

	test("does not mark a deleteOnFinish record as conflicted via stateConflicts", async () => {
		const tracked = { "article.md": record({ deleteOnFinish: true, unresolvedCount: 0 }) };
		const stateConflicts = new Set(["article.md"]);

		expect(
			await resolveConflictStatus(
				repo("plain\n"),
				of(tracked),
				change(FileStatus.modified, "article.md"),
				stateConflicts,
			),
		).toBe(FileStatus.modified);
	});

	test("still resolves decided move companions before consulting stateConflicts", async () => {
		const moved = record({
			path: "theirs/guide/start.md",
			placement: {
				decided: "incoming",
				from: "guide/start.md",
				group: "g",
				incoming: "theirs/guide/start.md",
				mine: "mine/guide/start.md",
			},
			unresolvedCount: 0,
		});
		const disk = {
			fileProvider: { exists: async () => false, read: async () => "" },
			path: new Path("catalog"),
		} as unknown as Repository;

		expect(
			await resolveConflictStatus(
				disk,
				of({ "theirs/guide/start.md": moved }),
				change(FileStatus.conflict, "mine/guide/start.md"),
				new Set(["mine/guide/start.md"]),
			),
		).toBe(FileStatus.delete);
	});
});
