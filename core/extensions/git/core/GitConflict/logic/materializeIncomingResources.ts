import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { parseLfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import { decodeResource, isExternalReference } from "@core/Resource/ResourceManager";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type Repository from "@ext/git/core/Repository/Repository";
import { resolutionOrder } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { JSONContent } from "@tiptap/core";

const DIAGRAM_TYPES = new Set(["diagrams", "drawio", "plant-uml", "mermaid", "c4-diagram", "ts-diagram"]);

const rawStringsFromNode = (node: JSONContent): string[] => {
	const attrs = node.attrs;
	const values: string[] = [];

	if (attrs) {
		switch (node.type) {
			case "image":
			case "inlineImage":
			case "openapi":
			case "openApi":
				if (typeof attrs.src === "string") values.push(attrs.src);
				break;
			case "video":
				if (typeof attrs.path === "string") values.push(attrs.path);
				if (typeof attrs.cover === "string") values.push(attrs.cover);
				break;
			case "imgs":
				if (Array.isArray(attrs.images)) {
					for (const image of attrs.images) if (typeof image === "string") values.push(image);
				}
				if (typeof attrs.imageFirst === "string") values.push(attrs.imageFirst);
				if (typeof attrs.imageSecond === "string") values.push(attrs.imageSecond);
				break;
			default:
				if (DIAGRAM_TYPES.has(node.type ?? "")) {
					if (typeof attrs.path === "string") values.push(attrs.path);
					if (typeof attrs.src === "string") values.push(attrs.src);
				}
				break;
		}
	}

	if (Array.isArray(node.marks)) {
		for (const mark of node.marks) {
			if (mark.type === "file" || (mark.type === "link" && mark.attrs?.isFile)) {
				const raw = mark.attrs?.resourcePath || mark.attrs?.href;
				if (typeof raw === "string") values.push(raw);
			}
		}
	}

	return values;
};

const collectSubtreeResources = (nodes: JSONContent[] | undefined, collected: Set<string>): void => {
	if (!nodes?.length) return;
	for (const node of nodes) {
		for (const raw of rawStringsFromNode(node)) {
			if (!raw || isExternalReference(raw)) continue;
			collected.add(raw);
		}
		collectSubtreeResources(node.content, collected);
	}
};

const walkConflicts = (nodes: JSONContent[] | undefined, collected: Set<string>): void => {
	if (!nodes?.length) return;
	for (const node of nodes) {
		if (node.type === "gitConflict") {
			const resolution = node.attrs?.resolution;
			if (resolution && resolutionOrder(resolution).includes("incoming")) {
				const incomingSide = node.content?.find(
					(child) => child.type === "gitConflictIncomingSide" || child.attrs?.kind === "incoming",
				);
				collectSubtreeResources(incomingSide?.content, collected);
			}
			continue;
		}
		walkConflicts(node.content, collected);
	}
};

export const collectAcceptedIncomingResources = (tree: JSONContent): string[] => {
	const collected = new Set<string>();
	walkConflicts(tree.content, collected);
	return [...collected];
};

export type MaterializeIncomingResourcesOptions = {
	tree: JSONContent;
	record?: ArticleConflictRecord | null;
	repo?: Pick<Repository, "path" | "gvc"> | null;
	fp?: FileProvider | null;
	pullLfs?: (repoPath: Path, commitOid: string) => Promise<void>;
};

const isMissingInTree = (error: unknown): boolean => {
	if (isNotFound(error)) return true;
	if (error instanceof LibGit2Error && error.code === GitErrorCode.FileNotFoundError) return true;
	return (error as { code?: unknown })?.code === GitErrorCode.FileNotFoundError;
};

const normalizeRelative = (raw: string): Path | null => {
	const decoded = decodeResource(new Path(raw)).value.replace(/^(?:\.\/)+/, "");
	if (!decoded || decoded.startsWith("/") || decoded.split("/").includes("..")) return null;
	return new Path(decoded);
};

const materializeIncomingResources = async ({
	tree,
	record,
	repo,
	fp,
	pullLfs,
}: MaterializeIncomingResourcesOptions): Promise<string[]> => {
	if (!record?.incoming || !record.incomingCommit?.oid || !repo?.gvc?.readFile || !fp?.exists || !fp?.write)
		return [];
	const rawPaths = collectAcceptedIncomingResources(tree);
	if (!rawPaths.length) return [];

	const incomingDir = new Path(record.incoming.path).parentDirectoryPath;
	const targetDir = new Path(record.path).parentDirectoryPath;
	const seenTargets = new Set<string>();
	const pendingWrites: { diskTarget: Path; repoPath: string; buf: Buffer }[] = [];

	for (const raw of rawPaths) {
		const rel = normalizeRelative(raw);
		if (!rel) continue;
		const sourceRepoPath = incomingDir.join(rel);
		const targetRepoPath = targetDir.join(rel);
		if (sourceRepoPath.value.startsWith("..") || targetRepoPath.value.startsWith("..")) continue;
		if (seenTargets.has(targetRepoPath.value)) continue;
		seenTargets.add(targetRepoPath.value);

		const diskTarget = repo.path.join(targetRepoPath);
		if (await fp.exists(diskTarget)) continue;

		let buf: Buffer;
		try {
			buf = Buffer.from(await repo.gvc.readFile(sourceRepoPath, { commit: record.incomingCommit.oid }));
		} catch (error) {
			if (isMissingInTree(error)) continue;
			throw error;
		}

		if (parseLfsPointer(buf)) {
			if (!pullLfs) continue;
			await pullLfs(sourceRepoPath, record.incomingCommit.oid);
			try {
				buf = Buffer.from(await repo.gvc.readFile(sourceRepoPath, { commit: record.incomingCommit.oid }));
			} catch (error) {
				if (isMissingInTree(error)) continue;
				throw error;
			}
			if (parseLfsPointer(buf)) continue;
		}

		pendingWrites.push({ buf, diskTarget, repoPath: targetRepoPath.value });
	}

	const written: string[] = [];
	for (const { buf, diskTarget, repoPath } of pendingWrites) {
		if (typeof fp.mkdir === "function" && !diskTarget.parentDirectoryPath.compare(repo.path)) {
			await fp.mkdir(diskTarget.parentDirectoryPath);
		}
		await fp.write(diskTarget, buf);
		written.push(repoPath);
	}
	return written;
};

export default materializeIncomingResources;
