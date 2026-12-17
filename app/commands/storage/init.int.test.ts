import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import init from "@app/commands/storage/init";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type FileStructure from "@core/FileStructue/FileStructure";
import GithubSourceAPI from "@ext/git/actions/Source/GitHub/logic/GithubSourceAPI";
import GitSourceApi from "@ext/git/actions/Source/GitSourceApi";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import User from "@ext/security/logic/User/User";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";

// Each test takes its own folder: `git init` again in a deleted folder at the same path fails on add_remote.
let name: string;
let catalogs = 0;

const storageData = (): GitStorageData => ({
	name,
	group: "group",
	source: {
		sourceType: SourceType.gitHub,
		domain: "github.com",
		protocol: "https",
		token: "token",
		userName: "test",
		userEmail: "test@test.test",
	},
});

let root: string;
let app: Application;
let ctx: Context;

const write = (path: string, content: string) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
};

const workspace = () => app.wm.current();
const fileStructure = () => Reflect.get(workspace(), "_fs") as FileStructure;
const catalog = () => workspace().getContextlessCatalog(name);

const initCatalog = () => {
	Reflect.set(init, "_app", app);
	return init.do({ ctx, catalogName: name, data: storageData() });
};

const expectGitRepository = async () => {
	const { repo } = await catalog();
	expect(repo).toBeInstanceOf(WorkdirRepository);
	await expect(repo.gvc.getCurrentBranchName()).resolves.toBeTruthy();
};

describe("storage/init of a catalog without git", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-storage-init-"));
		process.env.ROOT_PATH = root;
		app = await getApp();
		ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), user: new User() };
	});

	beforeEach(async () => {
		jest.spyOn(GitSourceApi.prototype, "assertStorageExist").mockResolvedValue();
		jest.spyOn(GithubSourceAPI.prototype, "createRepository").mockResolvedValue();
		jest.spyOn(GitCommands.prototype, "push").mockResolvedValue();

		name = `notion-${++catalogs}`;
		write(`${name}/.doc-root.yaml`, "title: Notion\n");
		write(`${name}/page.md`, "# Page\n");
		await app.wm.setWorkspace(workspace().path());
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	afterAll(async () => {
		await RepositoryProvider.resetRepo();
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("keeps the new repository when a catalog reload is reading the disk meanwhile", async () => {
		let releaseLoad: () => void;
		const loadReleased = new Promise<void>((resolve) => {
			releaseLoad = resolve;
		});
		const getCatalogByPath = fileStructure().getCatalogByPath.bind(fileStructure());
		jest.spyOn(fileStructure(), "getCatalogByPath").mockImplementationOnce(async (...args) => {
			await loadReleased;
			return getCatalogByPath(...args);
		});

		const reload = (await catalog()).update();
		await initCatalog();
		releaseLoad();
		await reload;

		await expectGitRepository();
	});

	test("keeps the new repository when a catalog reload finishes before it is attached", async () => {
		const initNew = app.rp.initNew.bind(app.rp);
		jest.spyOn(app.rp, "initNew").mockImplementationOnce(async (...args) => {
			const repo = await initNew(...args);
			await (await catalog()).update();
			return repo;
		});

		const pathname = await initCatalog();

		await expectGitRepository();
		expect(pathname).toBe(await (await catalog()).getPathname());
	});
});
