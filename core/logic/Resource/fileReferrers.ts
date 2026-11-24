import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { canonicalResource } from "@core/Resource/ResourceManager";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import { NAMES_FILES_UNSEEN } from "@ext/markdown/elements/onDocChange/resourceDeletions";
import MarkdownIt from "markdown-it";

export type Parse = (article: Article) => Promise<void>;

export const parseWith =
	(app: Pick<Application, "parser" | "parserContextFactory">, ctx: Context, catalog: ContextualCatalog): Parse =>
	async (article) => {
		await parseContent(article, catalog, ctx, app.parser, app.parserContextFactory);
	};

export interface FileReferrers {
	referrers: Article[];
	unreadable: Article[];
}

const articlesOf = async (catalog: ContextualCatalog): Promise<Article[]> => {
	const providers = Object.values(catalog.customProviders).filter(
		(provider): provider is ArticleProvider => provider instanceof ArticleProvider,
	);
	const provided = await Promise.all(providers.map((provider) => provider.getArticleList()));
	// `deref`: a catalog view filters its items, but an article hidden by it still uses its files.
	return [...catalog.deref.getContentItems(), ...provided.flat()];
};

/** Lower case: the scan only picks what to parse; the parsed paths then must match exactly. */
const spellingsOf = (file: Path): string[] => {
	const forms = [file.nameWithExtension.normalize("NFC"), file.nameWithExtension.normalize("NFD")];
	const spellings = forms.flatMap((name) => [name, encodeURI(name), encodeURIComponent(name)]);
	return [...new Set(spellings.map((spelling) => spelling.toLowerCase()))];
};

// The parser's own unescaping of a link: backslash escapes and every HTML entity.
const { unescapeAll } = new MarkdownIt().utils;

const rawOf = async (article: Article): Promise<string> => {
	const content = (await article.getContent()) ?? "";
	return `${content.toLowerCase()}\n${unescapeAll(content).toLowerCase()}`;
};

const namesFilesUnseen = (raw: string) => NAMES_FILES_UNSEEN.some((name) => raw.includes(name));

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const resourcesOf = (article: Article): Promise<string[]> =>
	article.parsedContent.read((p) => {
		const resourceManager = p?.parsedContext.getResourceManager();
		return resourceManager?.resources.map((src) => resourceManager.getAbsolutePath(src).value) ?? [];
	});

/**
 * Raw text first, parsing only where a file's name appears: one pass over the articles for all the files,
 * each article read and parsed at most once. Parsing every article of 2 000 takes ~2 s.
 */
export const findFilesReferrers = async (
	catalog: ContextualCatalog,
	files: Path[],
	isExcepted: (article: Article) => boolean,
	parse: (article: Article) => Promise<void>,
): Promise<Map<string, FileReferrers>> => {
	const found = new Map(files.map((file) => [file.value, { referrers: [], unreadable: [] } as FileReferrers]));
	if (!files.length) return found;
	const fileOf = new Map(files.map((file) => [canonicalResource(file), file.value]));
	const spellingsByFile = new Map(files.map((file) => [file.value, spellingsOf(file)]));
	const anyName = new RegExp([...new Set([...spellingsByFile.values()].flat())].map(escapeRegExp).join("|"));

	for (const article of await articlesOf(catalog)) {
		if (isExcepted(article)) continue;
		let raw = "";
		try {
			raw = await rawOf(article);
			if (!namesFilesUnseen(raw) && !anyName.test(raw)) continue;
			await parse(article);
		} catch {
			// Unreadable or broken: whether it uses the files it names is unknown, and unknown keeps them.
			const names = (file: Path) =>
				!raw || namesFilesUnseen(raw) || spellingsByFile.get(file.value).some((s) => raw.includes(s));
			for (const file of files.filter(names)) found.get(file.value).unreadable.push(article);
			continue;
		}
		for (const resource of new Set(await resourcesOf(article)))
			found.get(fileOf.get(canonicalResource(new Path(resource))))?.referrers.push(article);
	}
	return found;
};

export const findFileReferrers = async (
	catalog: ContextualCatalog,
	file: Path,
	isExcepted: (article: Article) => boolean,
	parse: (article: Article) => Promise<void>,
): Promise<FileReferrers> => (await findFilesReferrers(catalog, [file], isExcepted, parse)).get(file.value);

/** The files of `article`'s folder (or below) that no other article uses, in one pass over the catalog. */
export const filesOnlyItsOwn = async (
	article: Article,
	catalog: ContextualCatalog,
	fp: FileProvider,
	files: Path[],
	parse: (other: Article) => Promise<void>,
): Promise<Path[]> => {
	const own: Path[] = [];
	for (const file of files) {
		// `![](./)` points at the article's folder: never something to delete as a file.
		if (article.ref.path.parentDirectoryPath.subDirectory(file) && !(await fp.isFolder(file))) own.push(file);
	}
	const found = await findFilesReferrers(catalog, own, (other) => other === article, parse);
	return own.filter((file) => !found.get(file.value).referrers.length && !found.get(file.value).unreadable.length);
};

export const isOnlyItsOwn = async (
	article: Article,
	catalog: ContextualCatalog,
	fp: FileProvider,
	file: Path,
	parse: (other: Article) => Promise<void>,
): Promise<boolean> => (await filesOnlyItsOwn(article, catalog, fp, [file], parse)).length > 0;
