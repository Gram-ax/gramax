import Path from "@core/FileProvider/Path/Path";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import { expandShortEditorPath, isShortEditorPath } from "@ext/enterprise/pathname/shortEditorPath";

export const getGesAutoCloneTarget = (returnPath: string | undefined, repos: readonly string[]) => {
	if (!returnPath?.startsWith("/")) return;
	const pathname = returnPath.split(/[?#]/, 1)[0];
	const segments = RouterPathProvider.parseItemLogicPath(new Path(pathname)).fullPath;
	if (!isShortEditorPath(segments)) return;
	try {
		const { group, repo, refname } = RouterPathProvider.parseEditorPath(expandShortEditorPath(segments));
		const repository = `${group}/${repo}`;
		if (repos.includes(repository)) return { repo: repository, branch: refname };
	} catch (err) {
		if (err instanceof URIError) return;
		throw err;
	}
};
