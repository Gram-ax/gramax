import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type Path from "@core/FileProvider/Path/Path";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { LFS_FILTER_ATTR, resolveLfsExclude } from "@core/GitLfs/logic/autoLfsAttachments";
import collectAutoLfsPatterns from "@core/GitLfs/logic/collectAutoLfsPatterns";
import { workspaceLfsPolicy } from "@core/GitLfs/logic/workspaceManagedLfs";
import type ResourceManager from "@core/Resource/ResourceManager";
import { span } from "@ext/loggers/opentelemetry";
import type { Workspace } from "@ext/workspace/Workspace";

/**
 * The masks the catalog would gain: one per extension of the attachments its articles reference —
 * counting only the references that resolve to a real file inside the catalog — minus the
 * exclusions and minus anything an existing mask already covers.
 */
export const collectCatalogAutoLfsPatterns = async (
	app: Application,
	ctx: Context,
	catalog: Catalog,
	exclude: string[],
): Promise<string[]> => {
	const rootPath = catalog.getRootCategoryPath();
	const attributes = await catalog.repo.attributes(rootPath);
	const fp = app.wm.current().getFileProvider();
	// Keyed by path so an attachment several articles share is stat'ed once.
	const referenced = new Map<string, { resourceManager: ResourceManager; resource: Path }>();

	for (const item of catalog.getContentItems()) {
		try {
			await parseContent(item, catalog, ctx, app.parser, app.parserContextFactory);
		} catch (e) {
			// One article the parser chokes on must not take the whole feature down: on the enable path a
			// throw would roll the setting back, so the switch would refuse to turn on with nothing said.
			span()?.addEvent("attachment-parse-failed", { path: item.ref.path.value, error: String(e) });
			continue;
		}
		await item.parsedContent.read((p) => {
			if (!p) return;
			const resourceManager = p.parsedContext.getResourceManager();
			for (const resource of resourceManager.resources) {
				referenced.set(resourceManager.getAbsolutePath(resource).value, { resourceManager, resource });
			}
		});
	}

	const relPaths: string[] = [];

	// A resource is whatever a node pointed at: an absolute URL joins onto the article path and arrives
	// looking like a descendant of the root, and a link may point at a folder or at a file that is gone.
	// Masks are permanent, so only a path resolving to a real file under the root may mint one.
	// The file is looked up in either Unicode form: a link may spell its name differently from how it is stored.
	for (const { resourceManager, resource } of referenced.values()) {
		const absPath = (await resourceManager.resolveStored(resource))?.absolutePath;
		if (!absPath) continue;
		const relPath = rootPath.subDirectory(absPath)?.value;
		if (!relPath) continue;
		if (await fp.isFolder(absPath)) continue;
		relPaths.push(relPath);
	}

	return collectAutoLfsPatterns({
		exclude,
		patterns: attributes.findPatternsByAttr(LFS_FILTER_ATTR),
		relPaths,
	});
};

/** Masks for attachments pasted before the first publication, when there was no repository to mint them in. */
export const collectPendingAutoLfsPatterns = async (
	app: Application,
	ctx: Context,
	workspace: Workspace,
	catalog: Catalog,
): Promise<string[]> => {
	const policy = await workspaceLfsPolicy(workspace);
	if (!policy.auto) return [];
	return collectCatalogAutoLfsPatterns(app, ctx, catalog, resolveLfsExclude(undefined, catalog.props.lfs, policy));
};
