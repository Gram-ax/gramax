import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import type { ArticlePlacement } from "@ext/git/core/GitConflict/model/ArticleConflict";

type MovedFile = {
	path: string;
	status: GitMergeStatus;
	base?: { path: string; oid: string } | null;
	mineFallback?: { path: string; oid: string } | null;
	incoming?: { path: string; oid: string } | null;
	incomingCommit?: unknown;
	incomingChange?: unknown;
};

export type PairedMove<T extends MovedFile> = T & { placement: ArticlePlacement };

const segments = (path: string) => path.split("/");

const sharedTail = (paths: string[]): string[] => {
	const split = paths.map(segments);
	const tail: string[] = [];
	for (let i = 1; split.every((parts) => parts.length >= i); i++) {
		const segment = split[0][split[0].length - i];
		if (!split.every((parts) => parts[parts.length - i] === segment)) break;
		tail.unshift(segment);
	}
	return tail;
};

const head = (path: string, tail: string[]) => segments(path).slice(0, -tail.length).join("/");

/** Where each side put the moved thing (the article, or the folder it moved with), and what it is. */
export const placementPlaces = ({ from, incoming, mine }: Pick<ArticlePlacement, "from" | "mine" | "incoming">) => {
	const tail = sharedTail([from, mine, incoming]);
	const moved = tail.length > 1 ? tail[0] : tail.join("/");
	return {
		incoming: head(incoming, tail),
		mine: head(mine, tail),
		moved,
		movedInMine: [head(mine, tail), moved].filter(Boolean).join("/"),
	};
};

/**
 * A folder moved as a whole leaves a tail longer than the file name: its articles share the moved
 * folder, and they go where the folder goes.
 */
const groupOf = (from: string, mine: string, incoming: string, tail: string[]) => {
	const moved = tail.length > 1 ? tail[0] : tail.join("/");
	return [head(from, tail), head(mine, tail), head(incoming, tail), moved].join("|");
};

/**
 * Both sides moved one article, each to a place of its own. Git reports it as three paths: the old
 * one deleted by both, and a new one added by each side. Told apart from three unrelated files by the
 * path they still share after the moved prefix, and only when that match is the single one.
 */
const pairBothMoved = <T extends MovedFile>(files: T[]) => {
	const deleted = files.filter((file) => file.status === GitMergeStatus.BothDeleted && file.base);
	const mine = files.filter((file) => file.status === GitMergeStatus.AddedByUs && file.mineFallback);
	const incoming = files.filter((file) => file.status === GitMergeStatus.AddedByThem && file.incoming);
	const used = new Set<T>();
	const paired: PairedMove<T>[] = [];
	const sources = new Map<string, T[]>();

	for (const from of deleted) {
		const name = segments(from.path).at(-1);
		const mineMatches = mine.filter((file) => !used.has(file) && segments(file.path).at(-1) === name);
		const incomingMatches = incoming.filter((file) => !used.has(file) && segments(file.path).at(-1) === name);
		const candidates = mineMatches.flatMap((ours) =>
			incomingMatches.map((theirs) => ({ ours, theirs, tail: sharedTail([from.path, ours.path, theirs.path]) })),
		);
		const longest = Math.max(0, ...candidates.map((candidate) => candidate.tail.length));
		const best = candidates.filter((candidate) => candidate.tail.length === longest);
		if (longest === 0 || best.length !== 1) continue;

		const { ours, theirs, tail } = best[0];
		used.add(from).add(ours).add(theirs);
		sources.set(ours.path, [from, ours, theirs]);
		paired.push({
			...ours,
			base: from.base,
			incoming: theirs.incoming,
			incomingChange: theirs.incomingChange ?? ours.incomingChange,
			incomingCommit: theirs.incomingCommit ?? ours.incomingCommit,
			placement: {
				from: from.path,
				group: groupOf(from.path, ours.path, theirs.path, tail),
				incoming: theirs.path,
				mine: ours.path,
			},
			status: GitMergeStatus.BothModified,
		});
	}

	return {
		paired,
		rest: files.filter((file) => !used.has(file)),
		/** The paths git reported for a move this joined, for the merge editor when the article gives it up. */
		sourcesOf: (file: { path: string }): T[] => sources.get(file.path) ?? [],
	};
};

/**
 * Files of a moved folder that are not articles go where its articles go: they are carried by the first
 * article of their group instead of being a question of their own. Without an article to carry them
 * they stay what git reported.
 */
export const attachCompanions = <T extends MovedFile>(paired: PairedMove<T>[]) => {
	const isArticle = (file: PairedMove<T>) => file.path.endsWith(".md");
	const articles = paired.filter(isArticle).map((file) => ({ ...file, placement: { ...file.placement } }));
	const loose: PairedMove<T>[] = [];
	for (const file of paired.filter((entry) => !isArticle(entry))) {
		const carrier = articles.find((article) => article.placement.group === file.placement.group);
		if (!carrier) {
			loose.push(file);
			continue;
		}
		const { from, incoming, mine } = file.placement;
		carrier.placement.companions = [...(carrier.placement.companions ?? []), { from, incoming, mine }];
	}
	return { articles, loose };
};

export default pairBothMoved;
