import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import { isPlacementOpen } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import type { ArticleConflictRecord, ConflictSide } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type Repository from "@ext/git/core/Repository/Repository";

const placeOf = (place: { mine: string; incoming: string }, side: ConflictSide) =>
	side === "incoming" ? place.incoming : place.mine;

const move = async (repo: Repository, from: string, to: string) => {
	if (from === to) return;
	const [source, target] = [repo.path.join(new Path(from)), repo.path.join(new Path(to))];
	if (!(await repo.fileProvider.exists(source))) return;
	if (!(await repo.fileProvider.exists(target.parentDirectoryPath)))
		await repo.fileProvider.mkdir(target.parentDirectoryPath);
	await repo.fileProvider.move(source, target);
};

/** The article and the files that go with it, from where they stand to the place taken. */
const relocate = async (repo: Repository, record: ArticleConflictRecord, side: ConflictSide) => {
	const placement = record.placement!;
	const current = placement.decided ?? "mine";
	await move(repo, record.path, placeOf(placement, side));
	for (const companion of placement.companions ?? []) {
		await move(repo, placeOf(companion, current), placeOf(companion, side));
	}
};

/**
 * Where an article both sides moved is to stand. The files move at once, so the reader looks at the
 * article where it will be published; every article of a folder moved as one goes with it.
 * Gives the repository path the article now has, or null when there was nothing to move.
 */
const settlePlacement = async (
	catalog: ContextualCatalog,
	manifest: ConflictManifestProvider,
	article: Article,
	side: ConflictSide,
): Promise<string | null> => {
	const { files } = await manifest.read();
	const own = files[catalog.getRepositoryRelativePath(article.ref).value];
	const group = own?.placement?.group;
	if (!own || !group) return null;

	const records = Object.values(files).filter((record) => record.placement?.group === group);
	for (const record of records) await relocate(catalog.repo, record, side);
	await manifest.apply({
		counts: records
			.filter(isPlacementOpen)
			.map((record) => ({ path: record.path, unresolvedCount: Math.max(record.unresolvedCount - 1, 0) })),
		placements: records.map((record) => ({ decided: side, path: record.path })),
	});
	await manifest.apply({
		relocations: records.map((record) => ({ from: record.path, to: placeOf(record.placement!, side) })),
	});

	await catalog.deref.update();
	catalog.repo.resetCachedStatus();
	return placeOf(own.placement!, side);
};

export default settlePlacement;
