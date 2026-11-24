import type { DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import type { RestoredArticles } from "@ext/git/core/RestoreFromRevision/restorePending";
import t from "@ext/localization/locale/translate";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

type Action = "added" | "modified" | "deleted" | "renamed" | "restored";

const ACTIONS: Action[] = ["restored", "deleted", "added", "renamed", "modified"];
const NAMES_IN_TITLE = 3;

const actionOf = (status: FileStatus, restored: boolean): Action => {
	if (restored) return "restored";
	if (status === FileStatus.new) return "added";
	if (status === FileStatus.delete) return "deleted";
	if (status === FileStatus.rename) return "renamed";
	return "modified";
};

/**
 * The first line names the articles, by what happened to them: History lists commits by it and a notification
 * carries it. "Update 43 files" told nobody that a section was deleted.
 */
const formatTitle = (
	articles: { title: string; action: Action; path: string; oldPath?: string }[],
	restored: RestoredArticles,
) => {
	if (articles.length === 1) {
		const [{ title, action, path, oldPath }] = articles;
		// An article renamed after it was returned is marked under the path it was returned to.
		return t(`git.publish.comment-article.${action}`)
			.replace("{{title}}", title)
			.replace("{{date}}", restored[path] ?? (oldPath && restored[oldPath]) ?? "");
	}
	const groups = ACTIONS.map((action) => ({ action, titles: articles.filter((a) => a.action === action) }))
		.filter((group) => group.titles.length)
		.map(({ action, titles }) => {
			const shown = titles
				.slice(0, NAMES_IN_TITLE)
				.map((a) => t("git.publish.comment-quote").replace("{{title}}", a.title));
			const more = titles.length - shown.length;
			const list = more
				? `${shown.join(", ")} ${t("git.publish.comment-more").replace("{{count}}", String(more))}`
				: shown.join(", ");
			return `${t(`git.publish.comment-group.${action}`)}: ${list}`;
		})
		.join("; ");
	return groups.charAt(0).toUpperCase() + groups.slice(1);
};

interface FormatCommentData {
	path: string;
	oldPath: string;
	title: string;
	action: Action;
	resources: {
		path: string;
		oldPath: string;
	}[];
}

const formatPath = ({ path, oldPath }: { path?: string; oldPath?: string }) => {
	if (path && oldPath && path !== oldPath) return `${oldPath} -> ${path}`;
	return path ?? oldPath;
};

const formatComment = (data: DiffTree, selectedFilePaths: Set<string>, restored: RestoredArticles = {}) => {
	if (!data) return "";
	const newSelectedFilePaths = new Set(selectedFilePaths);
	const formatCommentData: FormatCommentData[] = [];
	const flatTree = data.data;

	flatTree.forEach((item, currentIndex) => {
		if (item.type === "node") return;
		if (!newSelectedFilePaths.has(item.filepath.new)) return;

		const resources: { path: string; oldPath: string }[] = [];

		for (let i = currentIndex + 1; i < flatTree.length; i++) {
			const next = flatTree[i];
			if (next.indent <= item.indent) break;
			if (next.type === "resource") {
				resources.push({
					path: next.filepath.new,
					oldPath: next.filepath.old,
				});
			}
		}

		formatCommentData.push({
			path: item.filepath.new,
			oldPath: item.filepath.old,
			title: item.type === "item" ? item.name : "",
			action: actionOf(item.overview.status, item.filepath.new in restored || item.filepath.old in restored),
			resources,
		});

		newSelectedFilePaths.delete(item.filepath.new);
		if (item.filepath.old) newSelectedFilePaths.delete(item.filepath.old);

		resources.forEach((resource) => {
			newSelectedFilePaths.delete(resource.path);
			if (resource.oldPath) newSelectedFilePaths.delete(resource.oldPath);
		});
	});

	const paths: { path: string; prefix: string }[] = [];
	formatCommentData.forEach((data) => {
		paths.push({ path: formatPath({ path: data.path, oldPath: data.oldPath }), prefix: " - " });
		data.resources.forEach((resource) => {
			paths.push({ path: formatPath({ path: resource.path, oldPath: resource.oldPath }), prefix: "   - " });
		});
	});

	// In the interface language: the comment is prefilled for the user to read and edit.
	const articles = formatCommentData.filter((data) => data.title && data.path.endsWith(".md"));
	if (articles.length) {
		const title = formatTitle(articles, restored);
		if (paths.length === 1) return title;
		return `${title}\n\n${paths.map((data) => `${data.prefix}${data.path}`).join("\n")}`;
	}
	if (paths.length === 1) return t("git.publish.comment-one-file").replace("{{path}}", paths[0].path);
	const title = t("git.publish.comment-files").replace("{{count}}", String(paths.length));
	return `${title}\n\n${paths.map((data) => `${data.prefix}${data.path}`).join("\n")}`;
};

export default formatComment;
