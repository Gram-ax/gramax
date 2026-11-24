import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ApplicationCache from "@app/cache/ApplicationCache";
import startClone from "@app/commands/storage/startClone";
import startRecover from "@app/commands/storage/startRecover";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { Catalog } from "@core/FileStructue/Catalog/Catalog";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type { Workspace } from "@ext/workspace/Workspace";
import { waitFor } from "@testing-library/react";

const sourceData = {
	sourceType: SourceType.gitHub,
	domain: "localhost:8174",
	protocol: "http",
	token: "",
	userEmail: "test@test.test",
	userName: "test",
};

const gate = () => {
	let open: () => void;
	const opened = new Promise<void>((resolve) => {
		open = resolve;
	});
	return { opened, open: () => open() };
};

let root: string;
let app: Application;
let ctx: Context;

/** How the clone or the recovery of a catalog stands: what the card of the catalog draws. */
const progressType = (name: string): string | undefined => {
	const subject = cloneSubject(app.wm.current().path(), name);
	const operation = (["clone", "recover"] as const)
		.map((kind) => app.operations.find(kind, subject))
		.find((found) => found);
	if (!operation) return undefined;
	return operation.status === "done" ? "finish" : operation.status;
};

const waitForProgress = (name: string, type: "finish" | "error") =>
	waitFor(() => expect(progressType(name)).toBe(type), { timeout: 20_000 });

const rereadWorkspace = async (): Promise<Workspace> => {
	const before = app.wm.current();
	await app.wm.setWorkspace(before.path());
	const after = app.wm.current();
	expect(after).not.toBe(before);
	return after;
};

/** Starts a clone and returns once its hand-over to the workspace has begun. */
const startCloneUntilHandOver = async (
	name: string,
	handOver: (read: () => Promise<Catalog>) => Promise<Catalog>,
): Promise<void> => {
	const fs = app.wm.current().getFileStructure();
	const reached = gate();
	const readCatalog = fs.getCatalogByPath.bind(fs);
	jest.spyOn(fs, "getCatalogByPath").mockImplementationOnce(async (path, checkIsExists) => {
		reached.open();
		return handOver(() => readCatalog(path, checkIsExists));
	});

	const data = { source: sourceData, group: "", name: "remoteRep" } as never;
	await startClone.do({ ctx, path: new Path(name), data, branch: "master" });
	await reached.opened;
};

describe("A workspace read again while a catalog is being cloned into it", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-cloning-entry-"));
		process.env.ROOT_PATH = root;
		app = await getApp();
		ctx = await app.contextFactory.fromWeb({ language: "ru" });
		Reflect.set(startClone, "_app", app);
		Reflect.set(startRecover, "_app", app);
	});

	afterAll(async () => {
		await RepositoryProvider.resetRepo();
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	beforeEach(() => jest.spyOn(app.rp, "getSourceData").mockReturnValue(sourceData as never));

	afterEach(() => jest.restoreAllMocks());

	test("opens the catalog once the clone has handed it to the workspace it started in", async () => {
		const handOver = gate();
		await startCloneUntilHandOver("cloned", async (read) => {
			await handOver.opened;
			return read();
		});

		const current = await rereadWorkspace();
		expect(current.getAllCatalogs().get("cloned").props.isCloning).toBe(true);
		handOver.open();
		await waitForProgress("cloned", "finish");

		await waitFor(async () => expect(await current.getContextlessCatalog("cloned")).toBeInstanceOf(Catalog), {
			timeout: 20_000,
		});
		expect((await current.getContextlessCatalog("cloned")).repo.storage).toBeTruthy();
	}, 60_000);

	test("drops the catalog once a failed clone has removed its folder", async () => {
		const handOver = gate();
		await startCloneUntilHandOver("failed", async () => {
			await handOver.opened;
			throw new Error("the cloned catalog cannot be read");
		});

		const current = await rereadWorkspace();
		expect(current.getAllCatalogs().get("failed").props.isCloning).toBe(true);
		handOver.open();
		await waitForProgress("failed", "error");

		expect(existsSync(join(root, "failed"))).toBe(false);
		await waitFor(() => expect(current.getAllCatalogs().has("failed")).toBe(false), { timeout: 20_000 });
	}, 60_000);

	test("records a failed re-read of the cloned folder instead of leaving the rejection unhandled", async () => {
		const unhandled = jest.fn();
		process.on("unhandledRejection", unhandled);
		try {
			const handOver = gate();
			await startCloneUntilHandOver("unreadable", async (read) => {
				await handOver.opened;
				return read();
			});

			const current = await rereadWorkspace();
			const reread = jest
				.spyOn(current.getFileStructure(), "getCatalogEntryByPath")
				.mockRejectedValueOnce(new Error("the folder cannot be read"));
			handOver.open();
			await waitForProgress("unreadable", "finish");

			await waitFor(() => expect(reread).toHaveBeenCalledTimes(1));
			await new Promise((resolve) => setTimeout(resolve, 100));
			expect(unhandled).not.toHaveBeenCalled();
		} finally {
			process.off("unhandledRejection", unhandled);
		}
	}, 60_000);

	test("opens the catalog once a repository recovery that ran through the re-read is over", async () => {
		const data = { source: sourceData, group: "", name: "remoteRep" } as never;
		await startClone.do({ ctx, path: new Path("recovered"), data, branch: "master" });
		await waitForProgress("recovered", "finish");
		const catalog = await app.wm.current().getContextlessCatalog("recovered");
		const { repo } = catalog;
		catalog.setRepository(
			new BrokenRepository(
				repo.path,
				app.wm.current().getFileProvider(),
				repo.gvc,
				repo.storage,
				new ApplicationCache(),
			),
		);

		const recovered = gate();
		const reached = gate();
		// The node addon has no `recover` binding; on a healthy repository the native one returns at once.
		jest.spyOn(GitCommands.prototype, "recover").mockImplementationOnce(async () => {
			reached.open();
			await recovered.opened;
		});
		expect(await startRecover.do({ ctx, catalogName: "recovered" })).toEqual({ started: true });
		await reached.opened;

		const current = await rereadWorkspace();
		expect(current.getAllCatalogs().get("recovered").props.isCloning).toBe(true);
		recovered.open();
		await waitForProgress("recovered", "finish");

		await waitFor(async () => expect(await current.getContextlessCatalog("recovered")).toBeInstanceOf(Catalog), {
			timeout: 20_000,
		});
	}, 60_000);
});
