import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { canonicalResource, decodeResource, isExternalReference } from "@core/Resource/ResourceManager";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type { ArticleConflictRecord, RelocatedConflictResource } from "@ext/git/core/GitConflict/model/ArticleConflict";

export type RelocateMovedArticleResourcesOptions = {
	record: ArticleConflictRecord;
	manifest: ConflictManifestProvider;
	repoPath: Path;
	fp: FileProvider;
	collectResources: (markdown: string) => Promise<Path[]>;
};

const normalizeLocalRelative = (raw: Path): Path | null => {
	if (!raw?.value || isExternalReference(raw.value)) return null;
	const decoded = decodeResource(raw).value.replace(/^(?:\.\/)+/, "");
	if (!decoded || decoded.startsWith("/") || decoded.split("/").includes("..")) return null;
	return new Path(decoded);
};

const uniqueLocalPaths = (paths: Path[]): Path[] => {
	const seen = new Set<string>();
	const unique: Path[] = [];
	for (const raw of paths) {
		const rel = normalizeLocalRelative(raw);
		if (!rel) continue;
		const key = canonicalResource(rel);
		if (seen.has(key)) continue;
		seen.add(key);
		unique.push(rel);
	}
	return unique;
};

const siblingMarkdownSpellings = (rel: Path): string[] => {
	const forms = [rel.value, rel.value.normalize("NFC"), rel.value.normalize("NFD")];
	return [...new Set(forms.flatMap((form) => [form, encodeURI(form), encodeURIComponent(form)]))].map((s) =>
		s.toLowerCase(),
	);
};

const collectRemainingReferences = async (
	oldDirDisk: Path,
	fp: FileProvider,
	collectResources: (markdown: string) => Promise<Path[]>,
): Promise<{ keys: Set<string>; conflictedRaw: string[] }> => {
	const keys = new Set<string>();
	const conflictedRaw: string[] = [];
	if (!fp.exists || !fp.readdir || !(await fp.exists(oldDirDisk))) return { keys, conflictedRaw };

	let entries: string[];
	try {
		entries = await fp.readdir(oldDirDisk);
	} catch (error) {
		if (isNotFound(error)) return { keys, conflictedRaw };
		throw error;
	}
	for (const name of entries) {
		if (!name.toLowerCase().endsWith(".md")) continue;
		let content: string;
		try {
			content = await fp.read(oldDirDisk.join(new Path(name)));
		} catch (error) {
			if (isNotFound(error)) continue;
			throw error;
		}
		if (!content) continue;
		if (content.includes("<<<<<<<")) conflictedRaw.push(content.toLowerCase());
		try {
			const referenced = await collectResources(content);
			for (const raw of referenced) {
				const rel = normalizeLocalRelative(raw);
				if (rel) keys.add(canonicalResource(rel));
			}
		} catch {
			conflictedRaw.push(content.toLowerCase());
		}
	}
	return { keys, conflictedRaw };
};

const relocateMovedArticleResources = async ({
	record,
	manifest,
	repoPath,
	fp,
	collectResources,
}: RelocateMovedArticleResourcesOptions): Promise<RelocatedConflictResource[]> => {
	if (!record.base || record.placement) return [];
	const oldDir = new Path(record.base.path).parentDirectoryPath;
	const newDir = new Path(record.path).parentDirectoryPath;
	if (oldDir.compare(newDir)) return [];

	const stayedSide = record.mineFallback?.path === record.base.path ? record.mineFallback : null;
	if (!stayedSide) return [];

	const snapshot = await manifest.readSnapshot(stayedSide);
	if (snapshot.kind !== "available") return [];

	const candidates = uniqueLocalPaths(await collectResources(snapshot.content));
	if (!candidates.length) return [];

	const oldDirDisk = repoPath.join(oldDir);
	const newDirDisk = repoPath.join(newDir);
	const { keys: siblingKeys, conflictedRaw } = await collectRemainingReferences(oldDirDisk, fp, collectResources);
	const relocated: RelocatedConflictResource[] = [];

	for (const rel of candidates) {
		const from = oldDirDisk.join(rel);
		const to = newDirDisk.join(rel);
		if (!(await fp.exists(from)) || (await fp.exists(to))) continue;

		const key = canonicalResource(rel);
		if (siblingKeys.has(key)) continue;
		if (conflictedRaw.length) {
			const spellings = siblingMarkdownSpellings(rel);
			if (conflictedRaw.some((raw) => spellings.some((spelling) => raw.includes(spelling)))) continue;
		}

		if (typeof fp.mkdir === "function" && !to.parentDirectoryPath.compare(repoPath)) {
			await fp.mkdir(to.parentDirectoryPath);
		}
		await fp.move(from, to);
		relocated.push({ from: oldDir.join(rel).value, to: newDir.join(rel).value });
	}

	return relocated;
};

export default relocateMovedArticleResources;
