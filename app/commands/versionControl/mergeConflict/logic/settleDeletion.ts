import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import isIncomingDeletion from "@ext/git/core/GitConflict/logic/incomingDeletion";
import isMineDeletion from "@ext/git/core/GitConflict/logic/mineDeletion";
import type { ConflictSide } from "@ext/git/core/GitConflict/model/ArticleConflict";

/**
 * The article one side deleted: kept, or let go.
 *
 * Letting go does not remove it on the spot — it stays on screen, struck through, until the
 * operation it belongs to is finished, so what will go is visible while it can still be taken back.
 * Either way the index has to lose git's unmerged entry, and an ordinary `add` refuses a conflicted
 * path on purpose — hence the forced one.
 */
const settleDeletion = async (
	catalog: ContextualCatalog,
	manifest: ConflictManifestProvider,
	article: Article,
	side: ConflictSide,
) => {
	const repoPath = catalog.getRepositoryRelativePath(article.ref).value;
	const record = (await manifest.read()).files[repoPath];
	// Nothing here is a decision about a conflict that is not a deletion: "incoming" would read as
	// letting the article go, and the article would be scheduled to disappear on publish.
	if (!isIncomingDeletion(record) && !isMineDeletion(record)) return false;

	const deletingSide = isMineDeletion(record) ? "mine" : "incoming";
	const letGo = side === deletingSide;
	await manifest.apply({ deletions: [{ letGo, path: repoPath }] });
	await catalog.repo.gvc.add([new Path(repoPath)], true);
	catalog.repo.resetCachedStatus();
	return letGo;
};

export default settleDeletion;
