import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { GitAutoMerger } from "@ext/git/core/GitAutoMerger/GitAutoMerger";
import type GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type { MergeConflictInfo } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";

describe("GitAutoMerger", () => {
	const repoPath = new Path("repo");

	const createFileProvider = (overrides: Partial<FileProvider>): FileProvider =>
		({
			exists: jest.fn(),
			isFolder: jest.fn(),
			read: jest.fn(),
			write: jest.fn(),
			...overrides,
		}) as unknown as FileProvider;

	const createGitCommands = (): GitCommands =>
		({
			add: jest.fn(),
		}) as unknown as GitCommands;

	test("keeps conflict when conflicted file content is empty", async () => {
		const conflict: MergeConflictInfo = {
			ancestor: ".gitbook/assets/1 (1).png",
			ours: ".gitbook/assets/1 (1).png",
			theirs: null,
		};
		const fp = createFileProvider({
			exists: jest.fn().mockResolvedValue(true),
			isFolder: jest.fn().mockResolvedValue(false),
			read: jest.fn().mockResolvedValue(""),
		});
		const git = createGitCommands();
		const merger = new GitAutoMerger(fp, git, repoPath);

		await expect(merger.merge([conflict])).resolves.toEqual([conflict]);
		expect(fp.write).not.toHaveBeenCalled();
		// Nothing was auto-merged, so nothing is staged: an empty list would reach git as `.`.
		expect(git.add).not.toHaveBeenCalled();
	});

	test("keeps conflict when neither side points to an existing file", async () => {
		const conflict: MergeConflictInfo = {
			ancestor: ".gitbook/assets/1 (1).png",
			ours: ".gitbook/assets/1 (1).png",
			theirs: null,
		};
		const fp = createFileProvider({
			exists: jest.fn().mockResolvedValue(false),
		});
		const git = createGitCommands();
		const merger = new GitAutoMerger(fp, git, repoPath);

		await expect(merger.merge([conflict])).resolves.toEqual([conflict]);
		expect(fp.read).not.toHaveBeenCalled();
		expect(fp.write).not.toHaveBeenCalled();
		// Nothing was auto-merged, so nothing is staged: an empty list would reach git as `.`.
		expect(git.add).not.toHaveBeenCalled();
	});

	test("stages auto-merged comment files with repo-relative paths while writing under repoPath", async () => {
		const conflict: MergeConflictInfo = {
			base: { oid: "base-oid", path: "dir/article.comments.yaml" },
			incoming: { oid: "incoming-oid", path: "dir/article.comments.yaml" },
			incomingCommit: { authorEmail: "a@example.com", authorName: "A", oid: "commit-oid", timestamp: 0 },
			mine: { oid: "mine-oid", path: "dir/article.comments.yaml" },
		};
		const conflictedYaml = [
			"<<<<<<< Updated upstream",
			"abc:",
			"  comment:",
			"    dateTime: '2026-12-11T12:30:51.539Z'",
			"    content: incoming comment",
			"    user:",
			"      mail: a@example.com",
			"      name: A",
			"  answers: []",
			"=======",
			"{}",
			">>>>>>> Stashed changes",
			"",
		].join("\n");
		const fp = createFileProvider({
			exists: jest.fn().mockResolvedValue(true),
			isFolder: jest.fn().mockResolvedValue(false),
			read: jest.fn().mockResolvedValue(conflictedYaml),
		});
		const git = createGitCommands();
		const merger = new GitAutoMerger(fp, git, repoPath);

		await expect(merger.merge([conflict])).resolves.toEqual([]);
		expect(fp.write).toHaveBeenCalledWith(
			new Path("repo/dir/article.comments.yaml"),
			expect.stringContaining("incoming comment"),
		);
		expect(git.add).toHaveBeenCalledWith([new Path("dir/article.comments.yaml")], true);
	});

	test("stages auto-merged comment file with repo-relative incoming path when mine is absent on disk", async () => {
		const conflict: MergeConflictInfo = {
			base: { oid: "base-oid", path: "dir/old.comments.yaml" },
			incoming: { oid: "incoming-oid", path: "dir/incoming.comments.yaml" },
			incomingCommit: { authorEmail: "a@example.com", authorName: "A", oid: "commit-oid", timestamp: 0 },
			mine: { oid: "mine-oid", path: "dir/mine.comments.yaml" },
		};
		const conflictedYaml = [
			"<<<<<<< HEAD",
			"abc:",
			"  comment:",
			"    dateTime: '2026-12-11T12:30:51.539Z'",
			"    content: incoming comment",
			"    user:",
			"      mail: a@example.com",
			"      name: A",
			"  answers: []",
			"=======",
			"{}",
			">>>>>>> feature",
			"",
		].join("\n");
		const fp = createFileProvider({
			exists: jest.fn(async (path: Path) => path.value === "repo/dir/incoming.comments.yaml"),
			isFolder: jest.fn().mockResolvedValue(false),
			read: jest.fn().mockResolvedValue(conflictedYaml),
		});
		const git = createGitCommands();
		const merger = new GitAutoMerger(fp, git, repoPath);

		await expect(merger.merge([conflict])).resolves.toEqual([]);
		expect(fp.write).toHaveBeenCalledWith(
			new Path("repo/dir/incoming.comments.yaml"),
			expect.stringContaining("incoming comment"),
		);
		expect(git.add).toHaveBeenCalledWith([new Path("dir/incoming.comments.yaml")], true);
	});
});
