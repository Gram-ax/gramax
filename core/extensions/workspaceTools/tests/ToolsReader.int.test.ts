import { readFileSync } from "node:fs";
import { join } from "node:path";
import getLink from "@app/commands/workspaceTools/getLink";
import getState from "@app/commands/workspaceTools/getState";
import getTree from "@app/commands/workspaceTools/getTree";
import TestContext from "@app/test/TestContext";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import ScopedCatalogs from "@ext/git/core/ScopedCatalogs/ScopedCatalogs";
import UiLanguage from "@ext/localization/core/model/Language";
import t from "@ext/localization/locale/translate";
import { toolsReference } from "../logic/ToolsReader";
import ToolsRuntime from "../logic/ToolsRuntime";
import type { ToolsTreeNode } from "../model/types";
import ToolsFixture, { git, md, SKELETON, TOOLS_NAME, writeFiles } from "./toolsFixture";

const PUBLISHED = {
	...SKELETON,
	"fragments/legal/_index.md": md("Legal", "", "order: 1\n"),
	"fragments/legal/req.md": md("Requisites", "Requisites v1\n\n![](./pic.png)", "order: 1\n"),
	"fragments/legal/pic.png": "published picture",
	"fragments/legal/disclaimer.md": md("Disclaimer", "Disclaimer v1", "order: 2\n"),
	"fragments/legal/deep/_index.md": md("Deep", "", "order: 3\n"),
	"fragments/legal/deep/nested.md": md("Nested", "Nested text"),
	"fragments/legal/dup.md": md("Legal twin", "Legal twin text", "order: 4\n"),
	"fragments/dup.md": md("Root twin", "Root twin text", "order: 2\n"),
	"fragments/empty.md": md("Empty", "", "order: 3\n"),
	"templates/howto.md": md("How-to", "How-to template text"),
};

const DOCS = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/a.md": md("A", '<fragment id="req" />'),
};

const outline = (nodes: ToolsTreeNode[]): unknown[] =>
	nodes.map((node) =>
		node.children.length ? [node.title, outline(node.children)] : `${node.title}${node.selectable ? "*" : ""}`,
	);

const contentOf = async (type: "fragment" | "template", id: string) => {
	const docs = await fixture.current.getContextlessCatalog("docs");
	const resolved = await ArticleProvider.resolve(docs, type, id);
	return resolved
		? { text: await resolved.article.getContent(), owner: resolved.owner, article: resolved.article }
		: null;
};

const pictureOf = async (owner: ReadonlyCatalog, article: Article) => {
	const path = article.ref.path.parentDirectoryPath.join(new Path("pic.png"));
	expect(owner.basePath.subDirectory(path)).not.toBeNull();
	return (await fixture.current.getFileProvider().readAsBinary(path)).toString();
};

const tellFetched = async () => {
	const repo = fixture.current.getAllCatalogs().get(TOOLS_NAME).repo;
	await repo.events.emit("fetch", { repo, force: false, remoteHeadChanged: true });
};

let fixture: ToolsFixture;
let ctx: TestContext;

describe("Reading the workspace tools from a clone of their repository", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		const app = await fixture.start(undefined, {}, "editor");
		ctx = new TestContext();
		for (const command of [getTree, getLink, getState]) Reflect.set(command, "_app", app);
	});

	afterEach(async () => {
		await fixture.discardLocalChanges();
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	test("reads an unchanged tool from origin/master, owned by that tree, picture included", async () => {
		const { text, owner, article } = await contentOf("fragment", "req");

		expect(text).toContain("Requisites v1");
		expect(owner.name).not.toBe(TOOLS_NAME);
		expect(owner.basePath.value.startsWith(".workspace/tools:")).toBe(true);
		expect(await pictureOf(owner, article)).toBe("published picture");
	});

	test("reads a published tool after another repository object of the tools folder dropped its published tree", async () => {
		const { owner, article } = await contentOf("fragment", "req");
		const tools = fixture.current.getAllCatalogs().get(TOOLS_NAME);
		const fs = fixture.current.getFileStructure();
		const twin = await fixture.app.rp.getRepositoryByPath(tools.basePath, fixture.current.getFileProvider());
		await twin.scopedCatalogs.getScopedCatalog(tools.basePath, fs, { reference: await toolsReference(twin) });

		twin.scopedCatalogs.invalidateCache();

		expect(await fixture.current.getFileProvider().read(article.ref.path)).toContain("Requisites v1");
		expect(await pictureOf(owner, article)).toBe("published picture");
	});

	test("finds a tool deep in its group, gives a shared id to the first tool depth first, and reads templates", async () => {
		expect((await contentOf("fragment", "nested")).text).toContain("Nested text");
		expect((await contentOf("fragment", "dup")).text).toContain("Legal twin text");
		expect((await contentOf("template", "howto")).text).toContain("How-to template text");
		expect(await contentOf("template", "req")).toBeNull();
		expect(await contentOf("fragment", "missing")).toBeNull();
	});

	test("reads a tool this user changed from the working tree, owned by the tools catalog, picture included", async () => {
		await fixture.edit({
			"fragments/legal/req.md": md("Requisites", "Requisites local\n\n![](./pic.png)", "order: 1\n"),
			"fragments/legal/pic.png": "local picture",
		});

		const { text, owner, article } = await contentOf("fragment", "req");

		expect(text).toContain("Requisites local");
		expect(owner.name).toBe(TOOLS_NAME);
		expect(owner.basePath.value).toBe(".workspace/tools");
		expect(await pictureOf(owner, article)).toBe("local picture");
		expect((await contentOf("fragment", "disclaimer")).owner.name).not.toBe(TOOLS_NAME);
	});

	test("reads a new tool from the working tree before it is published", async () => {
		await fixture.edit({ "fragments/legal/fresh.md": md("Fresh", "Fresh text") });

		expect((await contentOf("fragment", "fresh")).text).toContain("Fresh text");
	});

	test("finds no tool this user deleted, though it is published", async () => {
		await fixture.edit({ "fragments/legal/disclaimer.md": null });

		expect(await contentOf("fragment", "disclaimer")).toBeNull();
	});

	test("reads a moved tool at its new place", async () => {
		await fixture.edit({
			"fragments/legal/deep/nested.md": null,
			"fragments/nested.md": md("Nested", "Nested text, moved"),
		});

		const { text, owner } = await contentOf("fragment", "nested");
		expect(text).toContain("Nested text, moved");
		expect(owner.name).toBe(TOOLS_NAME);
	});

	test("keeps <fragment id> byte for byte when an article that embeds a tool is opened and saved", async () => {
		const docs = await fixture.current.getContextlessCatalog("docs");
		const article = docs.findItemByItemPath<Article>(new Path("docs/a.md"));
		const { parser, formatter, parserContextFactory } = fixture.app;

		await parseContent(article, docs, ctx, parser, parserContextFactory);
		const tree = await article.parsedContent.read((parsed) => parsed.tree);
		const context = await parserContextFactory.fromArticle(article, docs, UiLanguage.ru);

		expect(JSON.stringify(tree)).toContain("Requisites v1");
		expect(await formatter.render(tree, context)).toBe('<fragment id="req" />');
	});

	test("lays the working tree over the published tree of a group", async () => {
		expect(outline(await getTree.do({ ctx, type: "fragment" }))).toEqual([
			["Legal", ["Requisites*", "Disclaimer*", ["Deep", ["Nested*"]], "Legal twin*"]],
			"Root twin*",
			"Empty",
		]);

		await fixture.edit({
			"fragments/legal/disclaimer.md": null,
			"fragments/empty.md": md("Empty, filled", "Now it has text", "order: 3\n"),
			"fragments/legal/deep/fresh.md": md("Fresh", "Fresh text"),
		});

		expect(outline(await getTree.do({ ctx, type: "fragment" }))).toEqual([
			["Legal", ["Requisites*", ["Deep", ["Nested*", "Fresh*"]], "Legal twin*"]],
			"Root twin*",
			"Empty, filled*",
		]);
		expect(outline(await getTree.do({ ctx, type: "template" }))).toEqual(["How-to*"]);
	});

	test("links a tool to its article in the tools catalog, and an unknown one to its group", async () => {
		const tools = (await fixture.current.getContextlessCatalog(TOOLS_NAME)) as Catalog;
		const req = tools.findItemByItemPath(new Path(".workspace/tools/fragments/legal/req.md"));
		const group = tools.findItemByItemPath(new Path(".workspace/tools/fragments/_index.md"));

		expect(await getLink.do({ ctx, type: "fragment", id: "req" })).toEqual({
			pathname: await tools.getPathname(req),
		});
		expect(await getLink.do({ ctx, type: "fragment", id: "unknown" })).toEqual({
			pathname: await tools.getPathname(group),
		});
	});

	test("reports the catalog ready, with its links and the number of unpublished changes", async () => {
		await fixture.edit({ "fragments/legal/req.md": md("Requisites", "Requisites local", "order: 1\n") });

		const state = await getState.do({ ctx });

		expect(state).toMatchObject({
			enabled: true,
			catalogName: TOOLS_NAME,
			status: "ready",
			onDisk: true,
			unpublished: 1,
		});
		expect("error" in state).toBe(false);
		expect(state.enabled && Object.values(state.links).every((link) => !!link)).toBe(true);
	});

	test("names the groups in the interface language, and keeps them as they are on disk", async () => {
		const tools = (await fixture.current.getContextlessCatalog(TOOLS_NAME)) as Catalog;
		const group = tools.findItemByItemPath(new Path(".workspace/tools/fragments/_index.md"));

		expect(group.getTitle()).toBe(t("workspace-tools.group-fragments"));
		expect(tools.props.title).toBe(t("workspace-tools.catalog-title"));
		expect(readFileSync(join(fixture.tools, "fragments/_index.md"), "utf-8")).toContain("title: Fragments");
	});

	test("reads what another user published once a fetch moved origin/master, without a pull", async () => {
		fixture.commit(
			{
				"fragments/legal/disclaimer.md": md("Disclaimer", "Disclaimer v2", "order: 2\n"),
				"fragments/late.md": md("Late", "Late text", "order: 5\n"),
			},
			"v2",
		);
		await fixture.fetch();
		await tellFetched();

		expect((await contentOf("fragment", "disclaimer")).text).toContain("Disclaimer v2");
		expect((await contentOf("fragment", "late")).text).toContain("Late text");
		expect(readFileSync(join(fixture.tools, "fragments/legal/disclaimer.md"), "utf-8")).toContain("Disclaimer v1");
	});

	test("tells a published branch it cannot read from one that is missing, and forgets it once it reads", async () => {
		const runtime = ToolsRuntime.find(fixture.current);
		runtime.invalidatePublished(fixture.current.getAllCatalogs().get(TOOLS_NAME).repo);
		jest.spyOn(ScopedCatalogs.prototype, "getScopedCatalog").mockRejectedValueOnce(new Error("object not found"));

		expect(await contentOf("fragment", "req")).toBeNull();
		expect(runtime.error).toMatchObject({ kind: "read", message: t("workspace-tools.error-unreadable") });

		expect((await contentOf("fragment", "req")).text).toContain("Requisites v1");
		expect("error" in (await runtime.state())).toBe(false);
	});

	test("words a fetch the repository refused in the feature's own terms, any other in git's, and names its reason", async () => {
		const runtime = ToolsRuntime.find(fixture.current);
		const repo = fixture.current.getAllCatalogs().get(TOOLS_NAME).repo;
		const fetched = (error: string, code?: GitErrorCode) =>
			repo.events.emit("fetch", { repo, force: false, error, code, remoteHeadChanged: false });

		await fetched("Unauthorized", GitErrorCode.NotAuthorizedError);
		expect(runtime.error).toMatchObject({
			kind: "fetch",
			message: t("workspace-tools.error-server-no-access"),
			code: "no-access",
		});
		await fetched("Repository not found", GitErrorCode.RemoteRepositoryNotFoundError);
		expect(runtime.error).toMatchObject({
			kind: "fetch",
			message: t("workspace-tools.error-server-no-access"),
			code: "no-access",
		});
		await fetched("failed to connect to gitlab.test", GitErrorCode.NetworkConntectionError);
		expect(runtime.error).toMatchObject({
			kind: "fetch",
			message: t("workspace-tools.error-network"),
			code: "network",
		});
		await fetched("unexpected http status code: 502", GitErrorCode.HttpError);
		expect(runtime.error).toMatchObject({
			kind: "fetch",
			message: t("workspace-tools.error-unexpected"),
			details: "unexpected http status code: 502",
		});
		expect(runtime.error).not.toHaveProperty("code");

		await repo.events.emit("fetch", { repo, force: false, remoteHeadChanged: false });
		expect(runtime.error).toBeUndefined();
	});

	test("reads what a fetch brought to origin/master though the remote's default branch did not move", async () => {
		expect((await contentOf("fragment", "dup")).text).toContain("Legal twin text");
		fixture.commit({ "fragments/legal/dup.md": md("Legal twin", "Legal twin v2", "order: 4\n") }, "twin v2");
		await fixture.fetch();

		const repo = fixture.current.getAllCatalogs().get(TOOLS_NAME).repo;
		await repo.events.emit("fetch", { repo, force: false, remoteHeadChanged: false });
		await fixture.settle();

		expect((await contentOf("fragment", "dup")).text).toContain("Legal twin v2");
	});
});

describe("Reading the workspace tools after an interrupted sync", () => {
	beforeEach(async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		writeFiles(fixture.tools, { "fragments/legal/req.md": md("Requisites", "Requisites kept in stash") });
		git(fixture.tools, "add -A");
		git(fixture.tools, "stash push -q -m gx-stash");
		await fixture.start(undefined, {}, "editor");
	});

	afterEach(async () => {
		await fixture.dispose();
	});

	test("restores the user's tool before reading an ordinary article, without opening the tools catalog", async () => {
		expect(fixture.current.getAllCatalogs().get(TOOLS_NAME).upgrade("catalog")).toBeNull();
		expect(readFileSync(join(fixture.tools, "fragments/legal/req.md"), "utf-8")).toContain("Requisites v1");

		const resolved = await Promise.all(Array.from({ length: 3 }, () => contentOf("fragment", "req")));

		for (const { text } of resolved) expect(text).toContain("Requisites kept in stash");
		expect(git(fixture.tools, "stash list")).toBe("");
	});

	test("leaves a stash created in a terminal for the user to restore", async () => {
		git(fixture.tools, "stash pop -q");
		git(fixture.tools, "stash push -q -m personal-stash");

		expect((await contentOf("fragment", "req")).text).toContain("Requisites v1");
		expect(git(fixture.tools, "stash list")).toContain("personal-stash");
	});

	test("keeps state reads waiting until the first recovery has restored the stash", async () => {
		const { repo } = fixture.current.getAllCatalogs().get(TOOLS_NAME);
		let releaseReplay: () => void;
		let reachReplay: () => void;
		const released = new Promise<void>((resolve) => (releaseReplay = resolve));
		const replaying = new Promise<void>((resolve) => (reachReplay = resolve));
		const applyStash = repo.gvc.applyStash.bind(repo.gvc);
		const apply = jest.spyOn(repo.gvc, "applyStash").mockImplementationOnce(async (...args) => {
			reachReplay();
			await released;
			return applyStash(...args);
		});

		const first = repo.getState();
		let second: ReturnType<typeof repo.getState> | undefined;
		try {
			expect(await Promise.race([replaying.then(() => "replaying"), first.then(() => "finished")])).toBe(
				"replaying",
			);
			second = repo.getState();
			expect(await Promise.race([second.then(() => "read"), Promise.resolve().then(() => "waiting")])).toBe(
				"waiting",
			);
		} finally {
			releaseReplay();
			await Promise.allSettled([first, second]);
			apply.mockRestore();
		}

		expect(await second).toBe(await first);
		expect(readFileSync(join(fixture.tools, "fragments/legal/req.md"), "utf-8")).toContain(
			"Requisites kept in stash",
		);
		expect(git(fixture.tools, "stash list")).toBe("");
	});
});

describe("Reading the workspace tools while another window is syncing", () => {
	beforeEach(async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start(undefined, {}, "editor");
	});

	afterEach(async () => {
		Reflect.deleteProperty(navigator, "locks");
		jest.restoreAllMocks();
		await fixture.dispose();
	});

	test.each([false, true])("waits for the live sync, including when pull fails: %s", async (pullFails) => {
		const tools = fixture.current.getAllCatalogs().get(TOOLS_NAME);
		const writer = await fixture.app.rp.getRepositoryByPath(tools.basePath, fixture.current.getFileProvider());
		expect(writer).not.toBe(tools.repo);
		await writer.getState();
		writeFiles(fixture.tools, { "fragments/legal/req.md": md("Requisites", "Requisites local") });

		let releasePull: () => void;
		let reachPull: () => void;
		let readQueued: () => void;
		const released = new Promise<void>((resolve) => (releasePull = resolve));
		const pulling = new Promise<void>((resolve) => (reachPull = resolve));
		const queued = new Promise<"queued">((resolve) => (readQueued = () => resolve("queued")));
		const queues = new Map<string, Promise<unknown>>();
		const lockName = `gramax-repository:${writer.absolutePath.value}`;
		Object.defineProperty(navigator, "locks", {
			configurable: true,
			value: {
				request: (name: string, _options: unknown, run: () => Promise<unknown>) => {
					if (name === lockName && queues.has(name)) readQueued();
					const result = (queues.get(name) ?? Promise.resolve()).then(run);
					queues.set(
						name,
						result.catch(() => undefined),
					);
					return result;
				},
			},
		});
		const pullError = new Error("pull interrupted");
		jest.spyOn(writer.storage, "pull").mockImplementation(async () => {
			reachPull();
			await released;
			if (pullFails) throw pullError;
			return [];
		});
		// The conflict gate reads state from inside the mutation's event handlers.
		writer.events.on("before-git-change", async () => {
			expect((await writer.getState()).inner.value).toBe("default");
		});
		const syncing = writer.sync({ data: null }).then(
			() => null,
			(error: unknown) => error,
		);
		let reading: ReturnType<typeof contentOf>;
		try {
			await pulling;
			expect(git(fixture.tools, "stash list")).toContain("gx-stash");
			expect(readFileSync(join(fixture.tools, "fragments/legal/req.md"), "utf-8")).toContain("Requisites v1");
			reading = contentOf("fragment", "req");
			expect(await Promise.race([queued, reading.then(() => "read")])).toBe("queued");
			expect(git(fixture.tools, "stash list")).toContain("gx-stash");
		} finally {
			releasePull();
			await Promise.allSettled([syncing, reading]);
		}
		expect(await syncing).toBe(pullFails ? pullError : null);
		expect((await reading).text).toContain("Requisites local");
		expect(readFileSync(join(fixture.tools, "fragments/legal/req.md"), "utf-8")).toContain("Requisites local");
		expect(git(fixture.tools, "stash list")).toBe("");
	});

	test("reads initialized state in a second repository while sync is waiting for push", async () => {
		const { basePath, repo: reader } = fixture.current.getAllCatalogs().get(TOOLS_NAME);
		const writer = await fixture.app.rp.getRepositoryByPath(basePath, fixture.current.getFileProvider());
		expect(writer).not.toBe(reader);
		const state = await reader.getState();

		let releasePush: () => void;
		let reachPush: () => void;
		const released = new Promise<void>((resolve) => (releasePush = resolve));
		const pushing = new Promise<void>((resolve) => (reachPush = resolve));
		jest.spyOn(writer.storage, "getSyncCount").mockResolvedValue({
			pull: 0,
			push: 1,
			changed: 1,
			hasChanges: true,
		});
		jest.spyOn(writer.storage, "pull").mockResolvedValue([]);
		jest.spyOn(writer.storage, "push").mockImplementation(async () => {
			reachPush();
			await released;
		});

		const syncing = writer.sync({ data: null });
		let reading: ReturnType<typeof reader.getState> | undefined;
		try {
			expect(await Promise.race([pushing.then(() => "pushing"), syncing.then(() => "finished")])).toBe("pushing");
			reading = reader.getState();
			expect(await Promise.race([reading, Promise.resolve().then(() => "waiting")])).toBe(state);
		} finally {
			releasePush();
			await Promise.allSettled([syncing, reading]);
		}
		await syncing;
	});
});

describe("Reading the workspace tools from a bare clone", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS, "bare");
		await fixture.start();
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	test("reads refs/heads/master, which a forced fetch moves", async () => {
		const { text, owner, article } = await contentOf("fragment", "req");
		expect(text).toContain("Requisites v1");
		expect(await pictureOf(owner, article)).toBe("published picture");

		fixture.commit({ "fragments/legal/req.md": md("Requisites", "Requisites v2", "order: 1\n") }, "v2");
		await fixture.fetch();
		await tellFetched();

		expect((await contentOf("fragment", "req")).text).toContain("Requisites v2");
	});
});

describe("Reading the workspace tools from an empty repository", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture({}, DOCS, "empty");
		await fixture.start();
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	test("finds nothing and reports that the repository has no master", async () => {
		writeFiles(fixture.tools, {
			...SKELETON,
			"fragments/req.md": md("Unpublished", "Unpublished tool"),
			".gramax/fragments/hidden.md": md("Hidden", "Unpublished hidden fragment"),
		});
		expect(await contentOf("fragment", "req")).toBeNull();
		expect(await contentOf("fragment", "hidden")).toBeNull();

		const state = await ToolsRuntime.find(fixture.current).state();
		expect(state).toMatchObject({ enabled: true, status: "error", error: { kind: "empty" } });
		expect(state.enabled && state.links).toEqual({ catalog: null, fragments: null, templates: null });
	});

	test("reads master once a fetch brings it, though a first fetch moves no head", async () => {
		const first = join(fixture.root, "first-push");
		git(fixture.root, `clone -q ${fixture.upstream} first-push`);
		writeFiles(first, PUBLISHED);
		git(first, "add -A");
		git(first, 'commit -q -m "first"');
		git(first, "push -q origin HEAD:master");
		await fixture.fetch();

		expect((await contentOf("fragment", "req")).text).toContain("Requisites v1");
		expect(readFileSync(join(fixture.tools, "fragments/req.md"), "utf-8")).toContain("Unpublished tool");
		expect(await contentOf("fragment", "hidden")).toBeNull();
		expect("error" in (await ToolsRuntime.find(fixture.current).state())).toBe(false);
	});
});
