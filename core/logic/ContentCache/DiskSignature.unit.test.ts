import Path from "@core/FileProvider/Path/Path";
import { Article } from "@core/FileStructue/Article/Article";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";
import type { Workspace } from "@ext/workspace/Workspace";
import { ContentCache, DependencyCheck } from "./ContentCache";
import { articleDependency } from "./Dependency";
import { snapshotOf, workspaceDependencies } from "./WorkspaceFingerprints";

const PATH = "docs/a.md";
const BODY = "The body of a.";

/** An article as a scan leaves it: its file not read yet, its signature taken. */
const scanned = (signature: string | undefined, body = BODY) => {
	const read = jest.fn(async () => `---\ntitle: A\n---\n\n${body}`);
	const fs = {
		fp: { read },
		parseMarkdown: (raw: string) => ({ content: raw.split("\n\n")[1], props: { title: "A" }, bodyStartLine: 5 }),
		saveArticle: async () => 5,
	} as unknown as FileStructure;
	const article = new Article({
		ref: { path: new Path(PATH), storageId: "" } as ItemRef,
		parent: null,
		content: null,
		props: { title: "A" },
		logicPath: "docs/a",
		fs,
		lastModified: 0,
		diskSignature: signature,
	});
	return { article, read };
};

const workspaceOf = (article: Article) => {
	const catalog = {
		name: "docs",
		findItemByItemPath: (path: Path) => (path.value === PATH ? article : null),
		customProviders: { fragmentProvider: { getArticleList: async () => [] } },
	};
	return snapshotOf({
		getBaseCatalogByPath: () => ({ upgrade: async () => catalog }),
		getContextlessCatalog: async () => catalog,
		getFileProvider: () => ({ readAsBinary: async () => undefined }),
	} as unknown as Workspace);
};

/** What a parse of the article records about it, the file read once for the parse. */
const parsedDependency = async (article: Article) => articleDependency(article, await article.getContent());

describe("An article's dependency, checked by its file's signature", () => {
	test("holds without reading the file while the signature is the one it was parsed under", async () => {
		const parsed = await parsedDependency(scanned("4:100.000000001:7").article);
		const restarted = scanned("4:100.000000001:7");

		const fingerprint = await workspaceDependencies(workspaceOf(restarted.article))(parsed);

		expect(parsed.signature).toBe("4:100.000000001:7");
		expect(fingerprint?.fingerprint).toBe(parsed.fingerprint);
		expect(restarted.read).not.toHaveBeenCalled();
	});

	test("is read again when the signature has changed, and seen changed when the text did", async () => {
		const parsed = await parsedDependency(scanned("4:100.000000001:7").article);
		const rewritten = scanned("4:200.000000001:7", "Another body.");

		const fingerprint = await workspaceDependencies(workspaceOf(rewritten.article))(parsed);

		expect(rewritten.read).toHaveBeenCalled();
		expect(fingerprint?.fingerprint).not.toBe(parsed.fingerprint);
	});

	test("is read on a file system that gives no signature", async () => {
		const parsed = await parsedDependency(scanned(undefined).article);
		const restarted = scanned(undefined);

		expect(parsed.signature).toBeUndefined();
		expect((await workspaceDependencies(workspaceOf(restarted.article))(parsed))?.fingerprint).toBe(
			parsed.fingerprint,
		);
		expect(restarted.read).toHaveBeenCalled();
	});

	test("is not signed for a text an event filled in, as a template does", async () => {
		const { article } = scanned("4:100.000000001:7");
		await article.getContent();

		expect(articleDependency(article, "The template's body.").signature).toBeUndefined();
	});

	test("is not signed once the article in memory is no longer the file", async () => {
		const edited = scanned("4:100.000000001:7").article;
		await edited.updateContent("Edited in the app.");
		const renamedProps = scanned("4:100.000000001:7").article;
		renamedProps.setMergedProps({ title: "B" });
		const reloaded = scanned("4:100.000000001:7").article;
		await reloaded.reloadFromDisk();

		expect(edited.diskSignature).toBeUndefined();
		expect(renamedProps.diskSignature).toBeUndefined();
		expect(reloaded.diskSignature).toBeUndefined();
		expect((await parsedDependency(edited)).signature).toBeUndefined();
	});
});

describe("A cache entry read again under a new signature", () => {
	test("takes the new signature, so the next pass does not read the file", async () => {
		const parsed = await parsedDependency(scanned("4:100.000000001:7").article);
		const cache = new ContentCache<string>();
		cache.put("a", "parsed a", { list: [parsed], complete: true });

		// A checkout there and back: the same text, a new change time.
		const check = new DependencyCheck(workspaceDependencies(workspaceOf(scanned("4:300.000000001:7").article)));
		expect(await cache.take("a", check)).toBe("parsed a");

		const next = scanned("4:300.000000001:7");
		const nextCheck = new DependencyCheck(workspaceDependencies(workspaceOf(next.article)));
		expect(await cache.take("a", nextCheck)).toBe("parsed a");
		expect(next.read).not.toHaveBeenCalled();
		expect(cache.dependenciesOf("a")?.[0].signature).toBe("4:300.000000001:7");
	});
});

describe("A signed article whose file is unchanged", () => {
	test("is fingerprinted with its props of now: some are set in memory, not read from the file", async () => {
		const parsed = await parsedDependency(scanned("4:100.000000001:7").article);
		const restarted = scanned("4:100.000000001:7");
		Object.assign(restarted.article.props, { external: "The owner's new title" });

		const current = await workspaceDependencies(workspaceOf(restarted.article))(parsed);

		expect(restarted.read).not.toHaveBeenCalled();
		expect(current?.fingerprint).not.toBe(parsed.fingerprint);
	});
});

describe("An article whose text an event fills in, as a template does", () => {
	/** An article with an empty body that shows another's text; `template` is its text now. */
	const templated = (signature: string, template: string) => {
		const { article, read } = scanned(signature, "");
		article.events.on("item-get-content", ({ mutableContent }) => {
			mutableContent.content = template;
		});
		return { article, read };
	};

	test("stays unsigned however many passes find it unchanged, so a change of the template is seen", async () => {
		const parsed = await parsedDependency(templated("4:100.000000001:7", "Template v1").article);
		const cache = new ContentCache<string>();
		cache.put("a", "parsed a", { list: [parsed], complete: true });

		for (let pass = 0; pass < 2; pass++) {
			const check = new DependencyCheck(
				workspaceDependencies(workspaceOf(templated("4:100.000000001:7", "Template v1").article)),
			);
			expect(await cache.take("a", check)).toBe("parsed a");
		}
		const edited = templated("4:100.000000001:7", "Template v2");
		const check = new DependencyCheck(workspaceDependencies(workspaceOf(edited.article)));

		expect(cache.dependenciesOf("a")?.[0].signature).toBeUndefined();
		expect(await cache.take("a", check)).toBeUndefined();
		expect(edited.read).toHaveBeenCalled();
	});

	test("stays unsigned while its template is not there yet, so the template is filled in once it is", async () => {
		const { article } = scanned("4:100.000000001:7", "");
		Object.assign(article.props, { template: "missing" });

		const parsed = await parsedDependency(article);

		expect(await article.getContent()).toBe("");
		expect(parsed.signature).toBeUndefined();
	});
});
