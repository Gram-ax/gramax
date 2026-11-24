import { execSync } from "node:child_process";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { watchedCloneSubject } from "@ext/git/actions/Clone/logic/useRemoteProgress";
import { healthcheckEvents } from "@ext/git/core/GitCommands/errors/HealthcheckEvents";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { resolve } from "path";
import startRecover from "./startRecover";

process.env.ROOT_PATH = resolve(__dirname, `startRecover_tests_${process.pid}`);
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));

const CATALOG = "broken";
const sourceData = { sourceType: SourceType.gitHub, userName: "test", userEmail: "test@test.com" };
const storageData = { name: CATALOG, source: { ...sourceData, domain: "github.com" } } as unknown as GitStorageData;

let app: Application;

const setupApp = async () => {
	delete global.app;
	delete global.commands;
	delete global.config;
	app = await getApp();
	Reflect.set(startRecover, "_app", app);
};

const currentCatalog = () => app.wm.current().getContextlessCatalog(CATALOG);

/** The recover itself is a reclone from the remote; here it succeeds without touching the network. */
const recover = async () => {
	const recoverCall = jest.spyOn(app.rp, "recover");
	const ctx = await app.contextFactory.fromWeb({ language: "ru" });
	const result = await startRecover.do({ ctx, catalogName: CATALOG });
	expect(result).toEqual({ started: true });
	await recoverCall.mock.results[0].value;
};

describe("storage/startRecover", () => {
	beforeAll(async () => {
		await dfp.delete(p("."));
		await dfp.write(p(`${CATALOG}/.doc-root.yaml`), `title: ${CATALOG}\n`);
		await dfp.write(p(`${CATALOG}/article.md`), "---\ntitle: Article\n---\n\nbody");
		await GitVersionControl.init(dfp, p(CATALOG), sourceData);
		execSync("git remote add origin https://github.com/test/broken.git", {
			cwd: dfp.rootPath.join(p(CATALOG)).value,
		});

		jest.spyOn(GitStorage.prototype, "getSourceName").mockResolvedValue("github.com");
		jest.spyOn(GitStorage.prototype, "getStorageData").mockResolvedValue(storageData);
		jest.spyOn(BrokenRepository.prototype, "recover").mockResolvedValue({ isCancelledByUser: false });

		await setupApp();
		jest.spyOn(app.rp, "getSourceData").mockReturnValue(sourceData as never);
	});

	afterAll(async () => {
		jest.restoreAllMocks();
		await RepositoryProvider.resetRepo();
		await dfp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("a recovered catalog no longer reports its repository as broken", async () => {
		const catalog = await currentCatalog();
		const repoPath = dfp.rootPath.join(catalog.repo.path).value;
		// Core runs the healthcheck on the report, and only a repository that fails it is marked broken.
		const healthcheck = jest
			.spyOn(GitVersionControl.prototype, "healthcheck")
			.mockRejectedValue(new Error("the index is locked"));
		await healthcheckEvents.emit("healthcheck-failed", { repoPath, error: new Error("the index is locked") });
		healthcheck.mockRestore();

		const ctx = await app.contextFactory.fromWeb({ language: "ru" });
		const presenter = app.sitePresenterFactory.fromContext(ctx);
		expect((await currentCatalog()).repo).toBeInstanceOf(BrokenRepository);
		expect((await presenter.serializeCatalogProps(await currentCatalog())).repositoryError).toBeTruthy();

		await recover();

		// The client's refreshPage re-reads exactly this; a broken repository here keeps the recover dialog up.
		const recovered = await currentCatalog();
		expect(recovered.repo).not.toBeInstanceOf(BrokenRepository);
		expect((await presenter.serializeCatalogProps(recovered)).repositoryError).toBeNull();
		expect(catalog.repo).toBe(recovered.repo);

		// The recover dialog finds the recovery by the name the page holds for the catalog.
		const { name } = await presenter.serializeCatalogProps(recovered);
		const watched = app.operations.find("recover", watchedCloneSubject(app.wm.current().path(), name));
		expect(watched).toMatchObject({ status: "done" });
	});

	test("a recovery is an operation when the command answers, and a second request joins it", async () => {
		const catalog = await currentCatalog();
		const repoPath = dfp.rootPath.join(catalog.repo.path).value;
		const healthcheck = jest
			.spyOn(GitVersionControl.prototype, "healthcheck")
			.mockRejectedValue(new Error("the index is locked"));
		await healthcheckEvents.emit("healthcheck-failed", { repoPath, error: new Error("the index is locked") });
		healthcheck.mockRestore();
		let finish: () => void;
		const recovering = jest
			.spyOn(BrokenRepository.prototype, "recover")
			.mockImplementation(() => new Promise((resolve) => (finish = () => resolve({ isCancelledByUser: false }))));
		const subject = watchedCloneSubject(app.wm.current().path(), CATALOG);
		const ctx = await app.contextFactory.fromWeb({ language: "ru" });
		const calls = recovering.mock.calls.length;

		expect(await startRecover.do({ ctx, catalogName: CATALOG })).toEqual({ started: true });
		const going = app.operations.find("recover", subject);
		expect(going).toMatchObject({ status: "running" });

		expect(await startRecover.do({ ctx, catalogName: CATALOG })).toEqual({ started: true });

		expect(recovering).toHaveBeenCalledTimes(calls + 1);
		expect(app.operations.find("recover", subject).id).toBe(going.id);
		const settled = new Promise<void>((resolve) => app.operations.onSettled("recover", subject, () => resolve()));
		finish();
		await settled;
		expect(app.operations.find("recover", subject)).toMatchObject({ id: going.id, status: "done" });
	});
});
