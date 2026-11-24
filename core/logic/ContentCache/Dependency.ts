import type Path from "@core/FileProvider/Path/Path";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Item } from "@core/FileStructue/Item/Item";
import { XxHash } from "@core/Hash/Hasher";
import type { ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";

export type DependencyKind = "article" | "fragment" | "file" | "prop" | "catalog-settings";

/**
 * A source a parse result is built from, keyed so that its fingerprint can be taken again without parsing.
 * The fingerprint is of what the parse read; `null` when it found nothing there.
 */
export interface Dependency {
	kind: DependencyKind;
	key: string;
	fingerprint: string | null;
}

/** `complete: false` when the result also rests on something no dependency can tell, like an answer of a server. */
export interface Dependencies {
	list: Dependency[];
	complete: boolean;
}

export interface DependencySink {
	dependOn(dependency: Dependency): void;
	markIncomplete(): void;
}

export class DependencySet implements DependencySink {
	private readonly _byKey = new Map<string, Dependency>();
	private _complete = true;

	/** A source read twice with different contents leaves the result built from both versions: no fingerprint fits it. */
	dependOn(dependency: Dependency): void {
		const id = dependencyId(dependency);
		const known = this._byKey.get(id);
		if (known && known.fingerprint !== dependency.fingerprint) this._complete = false;
		this._byKey.set(id, dependency);
	}

	markIncomplete(): void {
		this._complete = false;
	}

	snapshot(): Dependencies {
		return { list: [...this._byKey.values()], complete: this._complete };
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

export const replayDependencies = (sink: DependencySink, { list, complete }: Dependencies): void => {
	for (const dependency of list) sink.dependOn(dependency);
	if (!complete) sink.markIncomplete();
};

/** Whether a parse result says which text of `article` it was made from. */
export const vouchesFor = ({ list }: Dependencies, article: Item): boolean =>
	list.some(({ kind, key }) => kind === "article" && key === article.ref.path.value);

/** The article's props and its text as a parse reads it: a template article's text comes with the template filled in. */
export const articleDependency = (article: Item, text: string): Dependency => ({
	kind: "article",
	key: article.ref.path.value,
	fingerprint: fingerprint(`${stableJson(article.props)}\n${text}`),
});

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
