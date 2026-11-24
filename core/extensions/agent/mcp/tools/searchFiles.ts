import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { agentConfig } from "../../core/agentConfig";
import { FileConverter } from "../parser";
import { LinkAdapter } from "../parser/adapters/linkAdapter";
import type { AgentFileHandler, AgentFileListing } from "../parser/agentFileHandler";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { type LineMatch, LineMatcher } from "../utils/lines";
import { SearchResults } from "../utils/searchResults";

type SearchFilesInput = {
	query: string;
	catalogName: string;
	maxMatches?: number;
	maxHits?: number;
	regex?: boolean;
};

type FileHit = { catalogName: string; filePath: string; matches: LineMatch[] };

type HitFiles = Partial<AgentFileListing> & { files?: AgentFileListing[] };

export async function runSearchFiles({
	app,
	ctx,
	input,
	sessionId,
}: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { query, catalogName, maxMatches, maxHits, regex } = input as SearchFilesInput;
	const queryText = query.trim();
	if (!queryText) return fail("query is required");
	const targetCatalogName = typeof catalogName === "string" ? catalogName.trim() : "";
	if (!targetCatalogName) return fail("catalogName is required");

	const wm = app.wm.current();
	const wmFp = wm.getFileProvider();
	const { searchFilesMaxMatchesDefault, searchFilesMaxMatchesLimit, searchScanDeadlineMs } = agentConfig;
	const hits: (FileHit & HitFiles)[] = [];
	const fileHandles = app.agentManager.sessions.fileHandles(sessionId);
	let hasMore = false;

	let hitsLimit: number;
	let matchesPerHit: number;
	let matcher: ReturnType<typeof LineMatcher.build>;
	try {
		hitsLimit = SearchResults.resolveMaxHits(maxHits);
		matchesPerHit = SearchResults.resolveMaxMatches(
			maxMatches,
			searchFilesMaxMatchesDefault,
			searchFilesMaxMatchesLimit,
		);
		matcher = LineMatcher.build(queryText, regex === true);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(regex === true ? `Invalid search request: ${msg}` : msg);
	}

	try {
		const catalog = await wm.getCatalog(targetCatalogName, ctx);
		const dirs = [catalog.basePath];
		const deadline = Date.now() + searchScanDeadlineMs;

		while (dirs.length > 0 && !hasMore) {
			const dir = dirs.pop();
			if (!dir) break;

			for (const item of await wmFp.getItems(dir)) {
				if (Date.now() > deadline) {
					hasMore = true;
					break;
				}

				const relativePath = catalog.getRepositoryRelativePath(item.path).value;
				const isExcluded = agentConfig.repoExcludedPathPatterns.some((pattern) => pattern.test(relativePath));
				if (isExcluded) {
					continue;
				}

				if (item.type === "dir") {
					dirs.push(item.path);
					continue;
				}
				if (item.type !== "file") continue;
				const fileName = item.path.nameWithExtension;
				if (
					FileConverter.isBinaryAttachment(fileName) ||
					FileConverter.isImage(fileName) ||
					FileConverter.isConvertible(fileName)
				)
					continue;

				const matches = LineMatcher.findAll(await wmFp.read(item.path), matcher, matchesPerHit);
				if (matches.length === 0) continue;

				if (hits.length === hitsLimit) {
					hasMore = true;
					break;
				}
				const hit: FileHit = { catalogName: targetCatalogName, filePath: relativePath, matches };
				hits.push(
					fileHandles
						? { ...hit, ...(await describeFiles(app, catalog.deref, item.path, hit, fileHandles)) }
						: hit,
				);
			}
		}

		return ok(hasMore ? { hits, hasMore } : { hits });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to search repository: ${msg}`);
	}
}

async function describeFiles(
	app: ToolExecutionContext["app"],
	catalog: Catalog,
	path: Path,
	{ filePath, matches }: FileHit,
	fileHandles: AgentFileHandler,
): Promise<HitFiles> {
	if (LinkAdapter.isResourceFile(new Path(filePath))) {
		const resource = await LinkAdapter.toFolderResource(catalog, path);
		return resource ? fileHandles.list(resource) : {};
	}
	const lines = matches.map(({ text, endText = "" }) => `${text}\n${endText}`).join("\n");
	const addresses = await LinkAdapter.fileAddressesIn(lines, app.wm, catalog, path, fileHandles);
	return fileHandles.filesIn(addresses.join("\n"));
}
