import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type { Article } from "@core/FileStructue/Article/Article";
import UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import ctx from "@ext/wordExport/tests/ContextMock";
import collectGoldenOutputs from "./collectGoldenOutputs";
import { buildGoldenWorkspace, compareWithGolden, FIXTURE_DOCS, goldenCatalogNames } from "./goldenWorkspace";

jest.setTimeout(30 * 60 * 1000);

jest.mock("react", () => ({
	...jest.requireActual("react"),
	useLayoutEffect: jest.requireActual("react").useEffect,
}));

const root = mkdtempSync(join(tmpdir(), "gx-golden-"));
const actualRoot = mkdtempSync(join(tmpdir(), "gx-golden-actual-"));

let app: Application;
let previousIssueTrackerUrl: string | undefined;

describe("Content tree golden outputs", () => {
	beforeAll(async () => {
		previousIssueTrackerUrl = process.env.ISSUE_TRACKER_URL;
		process.env.ISSUE_TRACKER_URL = "https://tracker.example.com/issue";
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
		global.ResizeObserver = jest.fn().mockImplementation(() => ({
			observe: jest.fn(),
			unobserve: jest.fn(),
			disconnect: jest.fn(),
		}));

		buildGoldenWorkspace(root);
		cpSync(join(FIXTURE_DOCS, "workspace.yaml"), join(root, "workspace.yaml"));

		process.env.ROOT_PATH = root;
		delete global.app;
		app = await getApp();
	});

	afterAll(() => {
		if (previousIssueTrackerUrl === undefined) delete process.env.ISSUE_TRACKER_URL;
		else process.env.ISSUE_TRACKER_URL = previousIssueTrackerUrl;
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test.each(goldenCatalogNames())("%s", async (catalogName) => {
		const catalog = await app.wm.current().getCatalog(catalogName, ctx);
		const articles = catalog.getItems() as Article[];

		const mismatches: string[] = [];
		for (const article of articles) {
			const articlePath = relative(catalogName, article.ref.path.value);
			const outputs = await collectGoldenOutputs(app, catalog, article, ctx);
			mismatches.push(...compareWithGolden(catalogName, articlePath, { ...outputs }, actualRoot));
		}

		expect(mismatches).toEqual([]);
	});
});
