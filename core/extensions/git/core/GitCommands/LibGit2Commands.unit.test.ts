import Path from "@core/FileProvider/Path/Path";
import LibGit2Commands from "@ext/git/core/GitCommands/LibGit2Commands";
import * as git from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

jest.mock("@ext/git/core/GitCommands/LibGit2IntermediateCommands", () => ({ status: jest.fn() }));

test("maps the native unresolved conflict count into git status", async () => {
	jest.mocked(git.status).mockResolvedValue([
		{
			added: 0,
			deleted: 0,
			path: "article.md",
			status: "conflict",
			unresolvedCount: 4,
		},
	]);
	const commands = new LibGit2Commands(new Path("repo"));

	const result = await commands.status("index", false, true);

	expect(result).toHaveLength(1);
	expect(result[0].path.value).toBe("article.md");
	expect(result[0].status).toBe(FileStatus.conflict);
	expect(result[0].unresolvedCount).toBe(4);
});
