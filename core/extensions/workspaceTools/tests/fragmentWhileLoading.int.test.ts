import ensure from "@app/commands/workspaceTools/ensure";
import * as env from "@app/resolveModule/env";
import TestContext from "@app/test/TestContext";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type { FragmentError } from "@ext/markdown/elements/fragment/edit/model/types";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type { JSONContent } from "@tiptap/core";
import * as ensureTools from "../logic/ensureTools";
import { inEveryLanguage } from "../logic/inEveryLanguage";
import { reloadTools } from "../logic/reloadTools";
import ToolsRuntime from "../logic/ToolsRuntime";
import type { ToolsFailure } from "../logic/toolsErrorText";
import ToolsFixture, { md, SERVED_GROUP, SKELETON, serveRepository } from "./toolsFixture";

const MOCK_SERVER = "localhost:8174";
const SERVED_NAME = "wt-while-loading";
const SERVED = `${SERVED_GROUP}/${SERVED_NAME}`;
const MISSING = `${SERVED_GROUP}/does-not-exist`;
const GES = { enterpriseCloud: { url: `http://${MOCK_SERVER}` } };
const DOCS = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/a.md": md("A", '<fragment id="req" type="workspace"/>'),
	"docs/b.md": md("B", '<fragment id="nope" type="workspace"/>'),
};
const user: GitSourceData = {
	sourceType: SourceType.gitLab,
	domain: MOCK_SERVER,
	protocol: "http",
	token: "",
	userEmail: "user@test.test",
	userName: "user",
};

let fixture: ToolsFixture;
let stopServing: () => void;
const ctx = new TestContext();

/** A user's page on the web: the clone runs with the user's GES source when the page asks for it. */
const startOnTheWeb = async (toolsRepository: string) => {
	fixture = new ToolsFixture({}, DOCS, "none");
	jest.spyOn(ensureTools, "ensureOnServer").mockResolvedValue(undefined);
	const app = await fixture.start(toolsRepository, GES, "editor");
	jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("web");
	jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([user]);
	jest.spyOn(app.rp, "getSourceData").mockReturnValue(user as never);
	Reflect.set(ensure, "_app", app);
};

type FragmentAttrs = { content: JSONContent[] | null; error?: FragmentError };

/** The fragment block of an article of another catalog, as its page parse left it; a fresh parse only when stale. */
const fragmentIn = async (path: string): Promise<FragmentAttrs> => {
	const docs = await fixture.current.getContextlessCatalog("docs");
	const article = docs.findItemByItemPath<Article>(new Path(path));
	const { parser, parserContextFactory } = fixture.app;
	await parseContent(article, docs, ctx, parser, parserContextFactory);
	return article.parsedContent.read(
		(content) => content.editTree.content.find((node) => node.type === "fragment").attrs as FragmentAttrs,
	);
};

const loadTools = async () => {
	await ensure.do({ ctx });
	await fixture.settle();
};

describe("A workspace fragment in an article while the workspace tools load", () => {
	beforeAll(() => {
		stopServing = serveRepository(SERVED_NAME, { ...SKELETON, "fragments/req.md": md("Requisites", "Req text") });
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		await fixture.dispose();
	});

	afterAll(() => stopServing());

	test("says it will appear, and appears once they land, without the article being opened again", async () => {
		await startOnTheWeb(SERVED);

		expect((await fragmentIn("docs/a.md")).error).toEqual({
			reason: "scope-not-ready",
			id: "req",
			state: "loading",
			text: inEveryLanguage("workspace-tools.fragment-loading"),
		});

		await loadTools();

		const landed = await fragmentIn("docs/a.md");
		expect(landed.error).toBeFalsy();
		expect(JSON.stringify(landed.content)).toContain("Req text");
	});

	test("says it is not shown once they failed to load", async () => {
		await startOnTheWeb(MISSING);
		expect((await fragmentIn("docs/a.md")).error).toMatchObject({ state: "loading" });

		await loadTools();

		expect((await fragmentIn("docs/a.md")).error).toEqual({
			reason: "scope-not-ready",
			id: "req",
			state: "failed",
			text: inEveryLanguage("workspace-tools.fragment-failed"),
		});
	});

	test("is named missing when the loaded tools do not have it", async () => {
		await startOnTheWeb(SERVED);
		await loadTools();

		expect((await fragmentIn("docs/b.md")).error).toMatchObject({ reason: "not-found-in-scopes", id: "nope" });
	});

	test("shows the tools after a reload that checked the server while it was parsed, and deleted nothing", async () => {
		await startOnTheWeb(SERVED);
		await loadTools();
		let reach: () => void;
		const reached = new Promise<void>((resolve) => (reach = resolve));
		let refuse: (failure: ToolsFailure) => void;
		const reloading = reloadTools(ToolsRuntime.find(fixture.current), {
			clone: async () => undefined,
			force: true,
			probe: () => {
				reach();
				return new Promise((resolve) => (refuse = resolve));
			},
		});

		await reached;
		expect((await fragmentIn("docs/a.md")).error).toMatchObject({ state: "loading" });
		refuse({ message: "offline", code: "network" });
		expect(await reloading).toMatchObject({ kind: "refused" });

		const shown = await fragmentIn("docs/a.md");
		expect(shown.error).toBeFalsy();
		expect(JSON.stringify(shown.content)).toContain("Req text");
	});
});
