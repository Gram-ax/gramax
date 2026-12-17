import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ArticleParser from "@core/FileStructue/Article/ArticleParser";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { getCatalogSettingsFiles } from "@core/FileStructue/Catalog/catalogSettingsFiles";
import type FileStructure from "@core/FileStructue/FileStructure";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import readProviderArticles from "@ext/articleProvider/logic/readProviderArticles";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { DiffTree2TreeFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import {
	findCommentOwnerArticle,
	getArticleResourcePaths,
	parseArticleSafe,
	resourceUsageKey,
} from "@ext/git/core/GitDiffItemCreator/articleResourceUsage";
import groupServiceFiles from "@ext/git/core/GitDiffItemCreator/groupServiceFiles";
import { partitionDiffFiles } from "@ext/git/core/GitDiffItemCreator/partitionDiffFiles";
import resolveDiffConflictFiles from "@ext/git/core/GitDiffItemCreator/resolveDiffConflictFiles";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import type { DiffResource } from "@ext/VersionControl/model/Diff";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

export type PublishChangesCount = {
	simple: number;
	extended: number;
};

const ZERO_COUNT: PublishChangesCount = { simple: 0, extended: 0 };
const COMMENT_WRAPPER_RE = /<comment\b[^>]*\bid=|\[comment:/;
const PREFIX_BOUNDARY_RE = /[\s(:"'=<]/;
const SUFFIX_BOUNDARY_RE = /[\s)\]"'>?#:,}]/;

const HEAD_ABSENCE_ERROR_CODES = new Set<string>([
	GitErrorCode.NotFoundError,
	GitErrorCode.FileNotFoundError,
	GitErrorCode.CurrentBranchNotFoundError,
	GitErrorCode.LocalRepositoryNotFoundError,
]);

const getGitErrorCode = (error: unknown): string | undefined => {
	const { props, cause } = (error ?? {}) as {
		props?: { errorCode?: string };
		cause?: { props?: { errorCode?: string } };
	};
	return props?.errorCode ?? cause?.props?.errorCode;
};

const isRepositoryGone = (error: unknown): boolean =>
	getGitErrorCode(error) === GitErrorCode.LocalRepositoryNotFoundError;

const isHeadEntryMissing = (error: unknown): boolean => {
	const code = getGitErrorCode(error);
	return Boolean(code && HEAD_ABSENCE_ERROR_CODES.has(code));
};

const hasBoundedPathMatch = (content: string, needle: string): boolean => {
	if (!needle) return false;
	let from = 0;
	while (from <= content.length - needle.length) {
		const idx = content.indexOf(needle, from);
		if (idx === -1) return false;

		const afterChar = content[idx + needle.length];
		const suffixOk = afterChar === undefined || SUFFIX_BOUNDARY_RE.test(afterChar);

		let prefixOk = false;
		if (idx === 0) {
			prefixOk = true;
		} else {
			const beforeChar = content[idx - 1];
			if (PREFIX_BOUNDARY_RE.test(beforeChar)) {
				prefixOk = true;
			} else if (beforeChar === "/" && idx >= 2 && content[idx - 2] === ".") {
				const beforeDot = content[idx - 3];
				prefixOk = beforeDot === undefined || PREFIX_BOUNDARY_RE.test(beforeDot);
			}
		}

		if (prefixOk && suffixOk) return true;
		from = idx + 1;
	}
	return false;
};

export const findReferencedPathsInMarkdown = (
	markdown: string,
	articleRepoPath: string,
	candidateResourcePaths: string[],
): string[] => {
	if (!markdown || candidateResourcePaths.length === 0) return [];
	const normalized = markdown.normalize("NFC");
	const articlePath = new Path(articleRepoPath);
	const expectedComments = articleRepoPath.endsWith(".md")
		? resourceUsageKey(articleRepoPath.replace(/\.md$/, ".comments.yaml"))
		: null;
	const hasComments = expectedComments ? COMMENT_WRAPPER_RE.test(normalized) : false;

	const matched: string[] = [];
	for (const candidate of candidateResourcePaths) {
		if (expectedComments && resourceUsageKey(candidate) === expectedComments) {
			if (hasComments) matched.push(candidate);
			continue;
		}
		const rel = articlePath.getRelativePath(new Path(candidate)).value.replace(/^\.\//, "");
		const variants = new Set([rel.normalize("NFC"), encodeURI(rel).normalize("NFC")]);
		for (const variant of variants) {
			if (hasBoundedPathMatch(normalized, variant)) {
				matched.push(candidate);
				break;
			}
		}
	}
	return matched;
};

const toDiffResource = (file: DiffTree2TreeFile): DiffResource => ({
	type: "resource",
	status: file.status,
	isChanged: true,
	title: file.path.nameWithExtension,
	filePath: {
		path: file.path.value,
		oldPath: file.oldPath?.value || file.path.value,
		hunks: [],
	},
	parentPath: { path: null, oldPath: null, hunks: [] },
	added: file.added ?? 0,
	deleted: file.deleted ?? 0,
	isLfs: file.isLfs ?? false,
	size: file.size ?? 0,
});

export const countPublishChanges = async (
	catalog: Catalog,
	articleParser: ArticleParser,
	fs: FileStructure,
): Promise<PublishChangesCount> => {
	if (!catalog?.repo || catalog.repo instanceof BrokenRepository || catalog.repo.gvc === null || catalog.repo.isBare)
		return ZERO_COUNT;

	// The index is already staged by versionControl/statuses, which triggers this count; staging again would re-walk the catalog.
	await catalog.repo.flushGitStaging?.({ resume: false });

	const gvc = catalog.repo.gvc;
	const info = await gvc
		.diff({
			compare: { type: "index" },
			renames: true,
			useMergeBase: false,
		})
		.catch((error) => {
			if (isRepositoryGone(error)) return null;
			throw error;
		});
	if (!info) return ZERO_COUNT;

	const files = await resolveDiffConflictFiles(catalog.repo, info.files, true);
	if (files.length === 0) return ZERO_COUNT;

	const { items: mdCandidates, resources } = partitionDiffFiles(files);

	let providersLoaded = false;
	const findExistingArticle = async (repoPath: Path): Promise<Article> => {
		const itemPath = catalog.getItemRefPath(repoPath);
		const found = catalog.findItemByItemPath<Article>(itemPath);
		if (found) return found;
		if (!providersLoaded) {
			providersLoaded = true;
			await readProviderArticles(catalog);
		}
		return itemAtItemPath<Article>(catalog, itemPath);
	};

	const items = new Map<string, Set<string>>();
	const existingArticles: { key: string; file: DiffTree2TreeFile; article: Article }[] = [];
	const headArticles: { key: string; oldPath: Path }[] = [];

	for (const file of mdCandidates) {
		if (file.status === FileStatus.delete) {
			const key = file.path.value;
			items.set(key, new Set());
			headArticles.push({ key, oldPath: file.oldPath || file.path });
			continue;
		}
		const article = await findExistingArticle(file.path);
		if (!article) {
			resources.push(file);
			continue;
		}
		const key = file.path.value;
		items.set(key, new Set());
		existingArticles.push({ key, file, article });
		if (file.status !== FileStatus.new) {
			headArticles.push({ key, oldPath: file.oldPath || file.path });
		}
	}

	if (resources.length === 0) {
		return { simple: items.size, extended: items.size };
	}

	const resourceUsageIndex = new Map<string, Set<string>>();
	const addUsage = (resourceRepoPath: string, ownerKey: string) => {
		const key = resourceUsageKey(resourceRepoPath);
		let owners = resourceUsageIndex.get(key);
		if (!owners) {
			owners = new Set();
			resourceUsageIndex.set(key, owners);
		}
		owners.add(ownerKey);
	};

	for (const { key, article } of existingArticles) {
		if (!(await parseArticleSafe(article, catalog, articleParser))) continue;
		const usedPaths = await getArticleResourcePaths(article, catalog);
		for (const usedPath of usedPaths) addUsage(usedPath, key);
	}

	const deletedOrRenamedResources = resources.filter(
		(resource) => resource.status === FileStatus.delete || resource.status === FileStatus.rename,
	);
	if (deletedOrRenamedResources.length > 0 && headArticles.length > 0) {
		const candidatePaths = deletedOrRenamedResources.map((r) => r.path.value);
		const headCommit = await gvc.getHeadCommit().catch((error) => {
			if (isHeadEntryMissing(error)) return null;
			throw error;
		});
		if (headCommit) {
			for (const { key, oldPath } of headArticles) {
				const oldContent = await gvc.showFileContent(oldPath, headCommit).catch((error) => {
					if (isHeadEntryMissing(error)) return null;
					throw error;
				});
				if (!oldContent) continue;
				for (const matchedPath of findReferencedPathsInMarkdown(oldContent, oldPath.value, candidatePaths)) {
					addUsage(matchedPath, key);
				}
			}
		}
	}

	const unassignedResources: DiffResource[] = [];

	for (const resource of resources) {
		const owners = resourceUsageIndex.get(resourceUsageKey(resource.path.value));
		if (owners && owners.size > 0) {
			for (const ownerKey of owners) {
				items.get(ownerKey)?.add(resource.path.value);
			}
			continue;
		}

		const commentOwner = await findCommentOwnerArticle({
			commentPath: resource.path,
			status: resource.status,
			catalog,
			fp: fs.fp,
			articleParser,
			resolveArticle: findExistingArticle,
		});
		if (commentOwner) {
			let assigned = items.get(commentOwner.articlePath);
			if (!assigned) {
				assigned = new Set();
				items.set(commentOwner.articlePath, assigned);
			}
			assigned.add(resource.path.value);
			continue;
		}

		unassignedResources.push(toDiffResource(resource));
	}

	const groupedResources = groupServiceFiles(unassignedResources, getCatalogSettingsFiles(catalog));

	const simple = items.size + groupedResources.length;
	let extended = 0;
	for (const assigned of items.values()) extended += 1 + assigned.size;
	for (const res of groupedResources) extended += 1 + (res.resources?.length ?? 0);

	return { simple, extended };
};
