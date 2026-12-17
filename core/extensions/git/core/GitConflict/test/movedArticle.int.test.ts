/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getConfig } from "@app/config/AppConfig";
import getApp from "@app/node/app";
import Path from "@core/FileProvider/Path/Path";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import type WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";

const ARTICLE = "article.md";
const MOVED = "moved.md";
const data = FileRepository.sourceData;

const git = (cwd: string, command: string) => execSync(`git ${command}`, { cwd, stdio: "pipe" }).toString().trim();

const commit = (cwd: string, message: string) => {
	git(cwd, "add -A");
	git(cwd, `commit -m "${message}"`);
};

const article = (body: string) => `---\ntitle: T\n---\n\n${body}\n`;

let fr: FileRepository;
let mine: WorkdirRepository;
let minePath: string;
let theirsPath: string;

const seed = (content: string) => {
	fs.writeFileSync(`${minePath}/${ARTICLE}`, content);
	commit(minePath, "seed");
	git(minePath, "push");
	git(theirsPath, "pull");
};

describe("an article the other side moved while I was editing it", () => {
	beforeEach(() => {
		fr = new FileRepository(__dirname);
		({ firstInstance: mine } = fr.create());
		minePath = fr.firstPath;
		theirsPath = fr.secondPath;
	});

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		fr.clear();
		fr = null;
	});

	test("a sync carries my unpublished edit to the new path", async () => {
		seed(article("First\n\nSecond"));

		git(theirsPath, `mv ${ARTICLE} ${MOVED}`);
		commit(theirsPath, "move");
		git(theirsPath, "push");

		fs.writeFileSync(`${minePath}/${ARTICLE}`, article("First, mine\n\nSecond"));

		const result = await mine.sync({ data });

		expect(result.conflicts.files).toEqual([]);
		expect(fs.existsSync(`${minePath}/${ARTICLE}`)).toBe(false);
		expect(fs.readFileSync(`${minePath}/${MOVED}`, "utf-8")).toContain("First, mine");
	});

	test("the sync remembers where the article I was changing went", async () => {
		seed(article("First\n\nSecond"));

		git(theirsPath, `mv ${ARTICLE} ${MOVED}`);
		commit(theirsPath, "move");
		git(theirsPath, "push");

		fs.writeFileSync(`${minePath}/${ARTICLE}`, article("First, mine\n\nSecond"));

		await mine.sync({ data });

		expect((await mine.conflictManifest.read()).moves).toEqual({
			[MOVED]: { oldPath: ARTICLE, path: MOVED },
		});
	});

	test("an article that moves while I am changing nothing passes without a word", async () => {
		seed(article("First"));

		git(theirsPath, `mv ${ARTICLE} ${MOVED}`);
		commit(theirsPath, "move");
		git(theirsPath, "push");

		await mine.sync({ data });

		expect((await mine.conflictManifest.read()).moves).toEqual({});
	});

	test("publishing my change closes the episode the sync opened", async () => {
		seed(article("First"));

		git(theirsPath, `mv ${ARTICLE} ${MOVED}`);
		commit(theirsPath, "move");
		git(theirsPath, "push");

		fs.writeFileSync(`${minePath}/${ARTICLE}`, article("First, mine"));
		await mine.sync({ data });
		expect(Object.keys((await mine.conflictManifest.read()).moves)).toEqual([MOVED]);

		await mine.publish({ commitMessage: "mine", data, filesToPublish: [new Path(MOVED)] });

		expect((await mine.conflictManifest.read()).moves).toEqual({});
	});
});

describe("one-sided article moves with conflicting edits", () => {
	let appRoot: string;
	let appFr: FileRepository;
	let appMinePath: string;
	let appTheirsPath: string;
	let prevRootPath: string | undefined;

	const setupCatalogRepo = async (seedFiles: Record<string, string>) => {
		prevRootPath = process.env.ROOT_PATH;
		appRoot = fs.mkdtempSync(join(tmpdir(), "gx-moved-conflict-"));
		appFr = new FileRepository(appRoot);
		const { firstInstance: appMine } = appFr.create();
		appMinePath = appFr.firstPath;
		appTheirsPath = appFr.secondPath;

		fs.writeFileSync(`${appMinePath}/.doc-root.yaml`, "title: Docs\n");
		for (const [relPath, content] of Object.entries(seedFiles)) {
			const full = `${appMinePath}/${relPath}`;
			fs.mkdirSync(join(full, ".."), { recursive: true });
			fs.writeFileSync(full, content);
		}
		commit(appMinePath, "seed");
		git(appMinePath, "push");
		git(appTheirsPath, "pull");

		process.env.ROOT_PATH = appRoot;
		delete global.app;
		delete global.config;
		const app = await getApp({ ...getConfig(), isReadOnly: false });
		jest.spyOn(app.rp, "getRepositoryByPath").mockResolvedValue(appMine);
		return await app.wm.current().getContextlessCatalog("FILE_WORKDIR1");
	};

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		appFr?.clear();
		jest.restoreAllMocks();
		if (appRoot) fs.rmSync(appRoot, { force: true, recursive: true });
		if (prevRootPath === undefined) delete process.env.ROOT_PATH;
		else process.env.ROOT_PATH = prevRootPath;
		delete global.app;
		delete global.config;
	});

	test("coalesces incoming move with conflicting edit and relocates unshared companion resources", async () => {
		const catalog = await setupCatalogRepo({
			"dir/article.md": article("First\n\nSecond"),
			"dir/pic.webp": "pic-bytes",
		});

		fs.mkdirSync(`${appTheirsPath}/nested/dir`, { recursive: true });
		git(appTheirsPath, "mv dir/article.md nested/dir/article.md");
		git(appTheirsPath, "mv dir/pic.webp nested/dir/pic.webp");
		fs.writeFileSync(`${appTheirsPath}/nested/dir/article.md`, article("First, incoming\n\nSecond"));
		commit(appTheirsPath, "incoming move and edit");
		git(appTheirsPath, "push");

		fs.writeFileSync(`${appMinePath}/dir/article.md`, article("First, mine\n\nSecond\n\n![local](./local.webp)"));
		fs.writeFileSync(`${appMinePath}/dir/local.webp`, "local-bytes");

		const result = await catalog.repo.sync({ data });

		expect(result.conflicts.files).toEqual([]);
		expect(fs.existsSync(`${appMinePath}/dir/article.md`)).toBe(false);
		expect(fs.readFileSync(`${appMinePath}/nested/dir/article.md`, "utf-8")).toContain("<<<<<<<");
		expect(fs.existsSync(`${appMinePath}/nested/dir/pic.webp`)).toBe(true);
		expect(fs.existsSync(`${appMinePath}/nested/dir/local.webp`)).toBe(true);
		expect(fs.existsSync(`${appMinePath}/dir/local.webp`)).toBe(false);

		const manifest = await catalog.repo.conflictManifest.read();
		expect(manifest.files["nested/dir/article.md"]).toBeDefined();
		expect(manifest.files["nested/dir/article.md"].placement).toBeUndefined();
		expect(manifest.moves["nested/dir/article.md"]).toEqual({
			oldPath: "dir/article.md",
			path: "nested/dir/article.md",
		});
		expect((await catalog.repo.getState()).inner.value).toBe("default");
	}, 60_000);

	test("coalesces mine move with incoming conflicting edit without placement dispute", async () => {
		const catalog = await setupCatalogRepo({
			"article.md": article("First\n\nSecond"),
		});

		fs.writeFileSync(`${appTheirsPath}/article.md`, article("First, incoming\n\nSecond"));
		commit(appTheirsPath, "incoming edit");
		git(appTheirsPath, "push");

		fs.mkdirSync(`${appMinePath}/sub`, { recursive: true });
		git(appMinePath, "mv article.md sub/_index.md");
		fs.writeFileSync(`${appMinePath}/sub/_index.md`, article("First, mine\n\nSecond"));

		const result = await catalog.repo.sync({ data });

		expect(result.conflicts.files).toEqual([]);
		expect(fs.existsSync(`${appMinePath}/article.md`)).toBe(false);
		expect(fs.readFileSync(`${appMinePath}/sub/_index.md`, "utf-8")).toContain("<<<<<<<");

		const manifest = await catalog.repo.conflictManifest.read();
		expect(manifest.files["sub/_index.md"]).toBeDefined();
		expect(manifest.files["sub/_index.md"].placement).toBeUndefined();
	}, 60_000);
});
