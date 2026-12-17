import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Item } from "@core/FileStructue/Item/Item";
import { XxHash } from "@core/Hash/Hasher";
import type { ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import type { MaterialUsageTarget } from "@ext/serach/Searcher";

export type DependencyKind = "article" | "fragment" | "template" | "file" | "prop" | "catalog-settings";

/**
 * A source a parse result is built from, keyed so that its fingerprint can be taken again without parsing.
 * The fingerprint is of what the parse read; `null` when it found nothing there.
 */
export interface Dependency {
	kind: DependencyKind;
	key: string;
	fingerprint: string | null;
	/**
	 * An article's: the signature its file had while it held the text, and the text's hash. While the file keeps the
	 * signature, the fingerprint is taken from the hash and today's props, and nothing is read. A file's: the
	 * signature the scan's listing saw while it held the fingerprinted contents.
	 */
	signature?: string;
	textHash?: string;
}

/** `complete: false` when the result also rests on something no dependency can tell, like an answer of a server. */
export interface Dependencies {
	list: Dependency[];
	complete: boolean;
	conflicted?: boolean;
}

export interface DependencySink {
	dependOn(dependency: Dependency): void;
	markIncomplete(): void;
	markConflicted?(): void;
}

export class DependencySet implements DependencySink {
	private readonly _byKey = new Map<string, Dependency>();
	private _complete = true;
	private _conflicted = false;

	/** A source read twice with different contents leaves the result built from both versions: no fingerprint fits it. */
	dependOn(dependency: Dependency): void {
		const id = dependencyId(dependency);
		const known = this._byKey.get(id);
		if (known && known.fingerprint !== dependency.fingerprint) {
			this._complete = false;
			this._conflicted = true;
		}
		this._byKey.set(id, dependency);
	}

	markIncomplete(): void {
		this._complete = false;
	}

	markConflicted(): void {
		this._complete = false;
		this._conflicted = true;
	}

	snapshot(): Dependencies {
		return {
			list: [...this._byKey.values()],
			complete: this._complete,
			...(this._conflicted && { conflicted: true }),
		};
	}
}

export const dependencyId = ({ kind, key }: Dependency): string => `${kind}\n${key}`;

/** Whether a source both lists name was read with other contents for `after` than for `before`. */
export const changedSince = (before: Dependency[], after: Dependency[]): boolean => {
	const fingerprints = new Map(before.map((dependency) => [dependencyId(dependency), dependency.fingerprint]));
	return after.some((dependency) => {
		const id = dependencyId(dependency);
		return fingerprints.has(id) && fingerprints.get(id) !== dependency.fingerprint;
	});
};

/** The article a `prop` dependency walked up from, and the prop. */
export const propKeyParts = (key: string): { path: string; name: string } => {
	const at = key.lastIndexOf("\n");
	return { path: key.slice(0, at), name: key.slice(at + 1) };
};

/** The catalog a `fragment` dependency looked the id up in, the scope it named, and the id. */
export const fragmentKeyParts = (key: string): { catalogName: string; scope: string | undefined; id: string } => {
	const [catalogName, scope, id] = key.split("\n");
	return { catalogName, scope: scope || undefined, id };
};

export const templateKeyParts = (key: string): { catalogName: string; id: string } => {
	const [catalogName, id] = key.split("\n");
	return { catalogName, id };
};

export const materialDependencyEvidence = (
	dependency: Dependency,
): MaterialUsageTarget["chain"][number] | undefined => {
	if (!dependency.fingerprint) return undefined;
	let reference: MaterialUsageTarget["chain"][number]["reference"];
	switch (dependency.kind) {
		case "fragment": {
			const { catalogName, scope, id } = fragmentKeyParts(dependency.key);
			reference = { kind: "fragment", id, lookedUpIn: catalogName, scope };
			break;
		}
		case "template": {
			const { catalogName, id } = templateKeyParts(dependency.key);
			reference = { kind: "template", id, lookedUpIn: catalogName };
			break;
		}
		default:
			return undefined;
	}
	const separator = dependency.fingerprint.indexOf("\n");
	return {
		material: {
			kind: reference.kind,
			owner: dependency.fingerprint.slice(0, separator),
			path: new Path(dependency.fingerprint.slice(separator + 1)).removeExtraSymbols.value,
		},
		reference,
	};
};

export const replayDependencies = (sink: DependencySink, { list, complete, conflicted }: Dependencies): void => {
	for (const dependency of list) sink.dependOn(dependency);
	if (conflicted) sink.markConflicted?.();
	if (!complete) sink.markIncomplete();
};

/** Whether a parse result says which text of `article` it was made from. */
export const vouchesFor = ({ list }: Dependencies, article: Item): boolean =>
	list.some(({ kind, key }) => kind === "article" && key === article.ref.path.value);

/** The article's props and its text as a parse reads it: a template article's text comes with the template filled in. */
export const articleDependency = (article: Article, text: string): Dependency => {
	const signature = article.diskSignatureOf(text);
	const textHash = fingerprint(text);
	return {
		kind: "article",
		key: article.ref.path.value,
		fingerprint: articleFingerprint(article, textHash),
		...(signature && { signature, textHash }),
	};
};

/** Props are part of it: some are set in memory, not read from the file, as an untranslated stub's title is. */
export const articleFingerprint = (article: Item, textHash: string): string =>
	fingerprint(`${stableJson(article.props)}\n${textHash}`);

export const missingArticle = (path: Path): Dependency => ({ kind: "article", key: path.value, fingerprint: null });

export const fragmentDependency = (
	lookedUpIn: ReadonlyCatalog,
	scope: string | undefined,
	id: string,
	found: ResolvedArticle | null,
): Dependency => ({
	kind: "fragment",
	key: [lookedUpIn.name, scope ?? "", id].join("\n"),
	fingerprint: found ? [found.owner.name, found.article.ref.path.value].join("\n") : null,
});

export const fileDependency = (path: Path, data: string | Uint8Array | null): Dependency => ({
	kind: "file",
	key: path.value,
	fingerprint: data == null ? null : fingerprint(data),
});

export const templateDependency = (
	lookedUpIn: ReadonlyCatalog,
	id: string,
	found: ResolvedArticle | null,
): Dependency => ({
	kind: "template",
	key: [lookedUpIn.name, id].join("\n"),
	fingerprint: found ? [found.owner.name, found.article.ref.path.value].join("\n") : null,
});

/** `value` is what the prop resolved to for the article, after its parents were walked. */
export const propDependency = (articlePath: Path, name: string, value: unknown): Dependency => ({
	kind: "prop",
	key: `${articlePath.value}\n${name}`,
	fingerprint: fingerprint(stableJson(value)),
});

export const catalogSettingsDependency = (catalog: ReadonlyCatalog): Dependency => ({
	kind: "catalog-settings",
	key: catalog.name,
	fingerprint: fingerprint(
		stableJson({ language: catalog.props.language, supportedLanguages: catalog.props.supportedLanguages }),
	),
});

const fingerprint = (data: string | Uint8Array): string =>
	typeof data === "string"
		? XxHash.xxhash.h64ToString(data)
		: XxHash.xxhash.h64Raw(data).toString(16).padStart(16, "0");

export const stableJson = (value: unknown): string =>
	JSON.stringify(value, (_, nested) =>
		nested && typeof nested === "object" && !Array.isArray(nested)
			? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
			: nested,
	) ?? "";
