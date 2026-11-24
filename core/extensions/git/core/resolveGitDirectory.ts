import { RustFs } from "@core/FileProvider/DiskFileProvider/DFPIntermediateCommands";
import Path from "@core/FileProvider/Path/Path";
import assert from "assert";

const resolveGitDirectory = async (repoPath: string): Promise<Path> => {
	const repo = RustFs.disk(repoPath);
	if ((await repo.stat(".git")).isDirectory()) return new Path(repoPath).join(new Path(".git"));

	const gitdir = (await repo.readFile(".git"))
		.toString()
		.trim()
		.match(/^gitdir: (.+)$/)?.[1];
	assert(gitdir, "Invalid gitdir file");
	return /^(\/|[a-z]:[\\/])/i.test(gitdir) ? new Path(gitdir) : new Path(repoPath).join(new Path(gitdir));
};

export default resolveGitDirectory;
