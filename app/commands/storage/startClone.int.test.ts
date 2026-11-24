import { createCommands } from "@app/commands";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import type PageDataContext from "@core/Context/PageDataContext";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { OperationState } from "@core/Operations/Operation";
import { watchedCloneSubject } from "@ext/git/actions/Clone/logic/useRemoteProgress";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type GitCloneData from "@ext/git/core/GitStorage/GitCloneData";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { resolve } from "path";

process.env.ROOT_PATH = resolve(__dirname, `startClone_tests_${process.pid}`);
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));

const CATALOG = "docs";
const source = { sourceType: SourceType.gitLab, domain: "gitlab.test", userName: "test", userEmail: "test@test.com" };
const data = { name: CATALOG, group: "group", source } as unknown as GitStorageData;

const receiving: RemoteProgress = {
	type: "chunkedTransfer",
	data: {
		id: 7,
		bytes: 2048,
		downloadSpeedBytes: 512,
		transfer: { type: "receivingObjects", data: { received: 3, indexed: 1, total: 10 } },
	},
};

let app: Application;
let commands: ReturnType<typeof createCommands>;
let git: { opts: GitCloneData; finish: () => void; fail: (error: Error) => void };
let cancelGit: jest.SpyInstance;

const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

const homePage = async () => {
	const ctx = await app.contextFactory.fromWeb({ language: "ru" });
	return await commands.page.getHomePageData.do({ ctx, path: "/" });
};

/** The operation the card of the catalog watches: named by `useRemoteProgress` from what the page was given. */
const watchedByCard = async (): Promise<OperationState> => {
	const { data, context } = await homePage();
	const link = data.catalogsLinks.find((it) => it.name === CATALOG);
	return app.operations.find("clone", watchedCloneSubject(currentWorkspacePath(context), link.name));
};

const currentWorkspacePath = ({ workspace }: PageDataContext) =>
	workspace.workspaces.find((it) => it.path === workspace.current).path;

const card = async () => (await homePage()).data.catalogsLinks.find((it) => it.name === CATALOG);

const startClone = async (options: { deleteIfExists?: boolean } = {}) => {
	const ctx = await app.contextFactory.fromWeb({ language: "ru" });
	return await commands.storage.startClone.do({ ctx, path: p(CATALOG), data, ...options });
};

describe("storage/startClone", () => {
	beforeEach(async () => {
		await dfp.delete(p("."));
		await dfp.mkdir(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
		app = await getApp();
		commands = createCommands(app);

		jest.spyOn(GitStorage, "clone").mockImplementation(
			(opts) =>
				new Promise<void>((finish, fail) => {
					git = { opts, finish, fail };
				}),
		);
		cancelGit = jest.spyOn(GitStorage, "cancel").mockResolvedValue(undefined);
	});

	afterEach(() => jest.restoreAllMocks());

	afterAll(async () => {
		await RepositoryProvider.resetRepo();
		await dfp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("answers at once, and the card of the catalog finds the clone by what the page gives it", async () => {
		expect(await startClone()).toEqual({ alreadyExist: false });
		await settled();

		expect(await card()).toMatchObject({ status: "cloning" });
		expect(await watchedByCard()).toMatchObject({ kind: "clone", status: "running", cancellable: true });

		git.opts.onProgress(receiving);

		expect((await watchedByCard()).progress).toEqual(receiving);
		git.finish();
		await settled();
	});

	test("the cancel of the operation stops git, and the cancelled catalog leaves the workspace", async () => {
		await startClone();
		await settled();
		const { id, subject } = await watchedByCard();

		await commands.operations.cancel.do({ id });
		await settled();
		expect(cancelGit).toHaveBeenCalledWith(git.opts.cancelToken, expect.anything(), p(CATALOG));
		const cloneSettled = new Promise<void>((resolve) =>
			app.operations.onSettled("clone", subject, () => resolve()),
		);
		git.fail(new GitError(GitErrorCode.CancelledOperation, null, { repositoryPath: CATALOG }, "clone"));
		await cloneSettled;

		expect(app.wm.current().getAllCatalogs().has(CATALOG)).toBe(false);
		expect(app.operations.find("clone", subject)).toMatchObject({ id, status: "cancelled" });
	});

	test("a clone the user cancelled that then broke off for another reason is still that cancel", async () => {
		await startClone();
		await settled();
		const { id, subject } = await watchedByCard();
		const workspace = app.wm.current();
		const removeCatalog = workspace.removeCatalog.bind(workspace);
		jest.spyOn(workspace, "removeCatalog").mockImplementation(async (name, deleteFromFs) => {
			await new Promise((resolve) => setTimeout(resolve, 80));
			return removeCatalog(name, deleteFromFs);
		});

		await commands.operations.cancel.do({ id });
		await settled();
		const cloneSettled = new Promise<void>((resolve) =>
			app.operations.onSettled("clone", subject, () => resolve()),
		);
		git.fail(
			new GitError(GitErrorCode.CloneError, new Error("connection reset"), { repositoryPath: CATALOG }, "clone"),
		);
		await cloneSettled;

		expect(app.wm.current().getAllCatalogs().has(CATALOG)).toBe(false);
		expect(app.operations.find("clone", subject)).toMatchObject({ id, status: "cancelled", error: null });
	});

	test("a request to clone a catalog that is being cloned joins the going clone and touches nothing", async () => {
		await startClone();
		await settled();
		const { id } = await watchedByCard();
		await dfp.write(p(`${CATALOG}/partial`), "half of the pack");

		expect(await startClone({ deleteIfExists: true })).toEqual({ alreadyExist: false });
		await settled();

		expect(GitStorage.clone).toHaveBeenCalledTimes(1);
		expect(await dfp.exists(p(`${CATALOG}/partial`))).toBe(true);
		expect(await watchedByCard()).toMatchObject({ id, status: "running" });

		await dfp.delete(p(CATALOG));
		git.finish();
		await settled();
	});

	test("a failed clone stays on the card as its error until the catalog is cloned again", async () => {
		await startClone();
		await settled();
		git.fail(new GitError(GitErrorCode.CloneError, new Error("no network"), { repositoryPath: CATALOG }, "clone"));
		await settled();

		expect(await card()).toMatchObject({ status: "cloning" });
		expect(await watchedByCard()).toMatchObject({
			status: "error",
			error: { props: { errorCode: GitErrorCode.CloneError } },
		});

		const failed = await watchedByCard();
		await commands.storage.removeCloneCatalog.do({ catalogName: CATALOG });
		await startClone();

		// The card reads the new clone, not what the last one ended with: the operation is there when the command answers.
		const started = app.operations.find("clone", failed.subject);
		expect(started.id).not.toBe(failed.id);
		expect(started).toMatchObject({ status: "queued", error: null });
		await settled();

		expect(await watchedByCard()).toMatchObject({ status: "running", error: null });
		git.finish();
		await settled();
	});

	test("a cloned catalog is in the workspace as a catalog, and its card no longer clones", async () => {
		await startClone();
		await settled();
		await dfp.write(p(`${CATALOG}/.doc-root.yaml`), "title: Docs\n");
		git.finish();
		await settled();

		// The hand-over of the cloned folder to the workspace is an async read, not a fixed number of ticks.
		for (let i = 0; i < 100 && (await card()).status === "cloning"; i++) await settled();

		expect(await card()).not.toMatchObject({ status: "cloning" });
		expect(await watchedByCard()).toMatchObject({ status: "done" });
	});
});
