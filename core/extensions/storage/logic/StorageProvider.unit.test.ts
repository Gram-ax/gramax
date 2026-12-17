/** @jest-environment node */
import ApplicationCache from "@app/cache/ApplicationCache";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { RunningOperation } from "@app/resolveModule/rustcall/running";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import CatalogRegistry from "@core/FileStructue/Catalog/CatalogRegistry";
import { XxHash } from "@core/Hash/Hasher";
import type { OperationDescriptor, OperationState } from "@core/Operations/Operation";
import OperationMirror, { type MirrorChannel, type MirrorSilence } from "@core/Operations/OperationMirror";
import OperationRegistry from "@core/Operations/OperationRegistry";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import getGitError from "@ext/git/core/GitCommands/errors/logic/getGitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import type { RecoverOptions } from "@ext/git/core/Repository/BrokenRepository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import t from "@ext/localization/locale/translate";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import StorageProvider, { CLONE_KINDS, type CloneOptions } from "@ext/storage/logic/StorageProvider";
import savedClones from "@ext/storage/logic/savedClones";
import { Workspace } from "@ext/workspace/Workspace";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(),
}));

const runIn = (environment: "tauri" | "web") => (getExecutingEnvironment as jest.Mock).mockReturnValue(environment);

const MAX_CONCURRENT = 3;
const WORKSPACE = "/ws";
const subject = cloneSubject(WORKSPACE, "docs");

type Deferred = { promise: Promise<unknown>; resolve: () => void; reject: (e: Error) => void };

const defer = (): Deferred => {
	let resolve: () => void;
	let reject: (e: Error) => void;
	const promise = new Promise<unknown>((res, rej) => {
		resolve = () => res(null);
		reject = rej;
	});
	// the queue only reaches these through Promise.race, which does not count as handling a rejection
	promise.catch(() => null);
	return { promise, resolve, reject };
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// the queue is private; the test drives it directly because there is no public way to occupy a slot
type QueueInternals = { [method: string]: (...args: unknown[]) => Promise<unknown> };

const takeSlot = (sp: StorageProvider, started: string[], name: string, d: Deferred) =>
	(sp as never as QueueInternals)
		._takeSlot(() => {
			started.push(name);
			return d.promise;
		})
		.catch(() => null);

const receiving: RemoteProgress = {
	type: "chunkedTransfer",
	data: {
		id: 7,
		bytes: 1024,
		downloadSpeedBytes: 512,
		transfer: { type: "receivingObjects", data: { received: 3, indexed: 1, total: 10 } },
	},
};

const cancelledByGit = () => new GitError(GitErrorCode.CancelledOperation, null, { repositoryPath: "docs" }, "clone");

const makeSaved = () => {
	const items = new Map<string, string>();
	const localStorage = {
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value),
	};
	(globalThis as { window?: unknown }).window = { localStorage };
	return {
		ids: (): string[] => savedClones.all(),
		save: (...ids: string[]) => ids.forEach(savedClones.add),
	};
};

const makeFs = (folder = { exists: false, files: [] as string[] }) => {
	const fp = {
		default: () => new DiskFileProvider(new Path(WORKSPACE)),
		exists: async () => folder.exists,
		readdir: async () => [...folder.files],
		delete: jest.fn(async (_path: Path) => {
			folder.exists = false;
		}),
	};
	return { fs: { fp } as never, fp };
};

const gitClone = (patch: Partial<CloneOptions> = {}): CloneOptions => ({
	out: new Path("docs"),
	subject,
	branch: "master",
	data: { source: { sourceType: SourceType.gitLab }, group: "g", name: "docs" } as never,
	...patch,
});

describe("StorageProvider clone queue", () => {
	it("never runs more clones at once than the limit allows", async () => {
		const sp = new StorageProvider(new OperationRegistry(), null);
		const started: string[] = [];
		const clones = Array.from({ length: 6 }, () => defer());

		// every clone is requested in the same tick, the way a workspace clones its catalogs
		const slots = clones.map((d, i) => takeSlot(sp, started, `rep-${i}`, d));

		await flush();
		expect(started).toEqual(["rep-0", "rep-1", "rep-2"]);

		clones[0].resolve();
		await flush();

		expect(started).toHaveLength(MAX_CONCURRENT + 1);
		expect(started).toContain("rep-3");

		for (const clone of clones) clone.resolve();
		await Promise.all(slots);
		expect(started).toHaveLength(clones.length);
	});

	it("hands the freed slot to the queue when a clone fails", async () => {
		const sp = new StorageProvider(new OperationRegistry(), null);
		const started: string[] = [];
		const clones = Array.from({ length: 4 }, () => defer());

		const slots = clones.map((d, i) => takeSlot(sp, started, `rep-${i}`, d));

		await flush();
		clones[0].reject(new Error("clone failed"));
		await flush();

		expect(started).toContain("rep-3");

		for (const clone of clones.slice(1)) clone.resolve();
		await Promise.all(slots);
	});
});

describe("StorageProvider clone cleanup", () => {
	const cloneThatFails = async (folder: { exists: boolean; files: string[] }) => {
		const sp = new StorageProvider(new OperationRegistry(), null);
		Reflect.set(sp, "_cloneStorageBasedOnType", async () => {
			folder.exists = true;
			folder.files.push(".git");
			throw new Error("already exists and is not an empty directory");
		});
		const { fs, fp } = makeFs(folder);

		const outcome = await sp.clone(fs, gitClone({ data: null }));

		return { outcome, deleted: fp.delete.mock.calls.map(([path]) => path.value) };
	};

	it("keeps a folder that had files before the clone", async () => {
		const { outcome, deleted } = await cloneThatFails({ exists: true, files: ["kit"] });

		expect(outcome.status).toBe("error");
		expect(deleted).toEqual([]);
	});

	it("removes what a failed clone made", async () => {
		for (const folder of [
			{ exists: false, files: [] },
			{ exists: true, files: [] },
		]) {
			const { outcome, deleted } = await cloneThatFails(folder);

			expect(outcome.status).toBe("error");
			expect(deleted).toEqual(["docs"]);
		}
	});
});

describe("StorageProvider clone when its folder cannot be removed or a listener throws", () => {
	const failingClone = (sp: StorageProvider, error: Error) => {
		const folder = { exists: false, files: [] as string[] };
		Reflect.set(sp, "_cloneStorageBasedOnType", async () => {
			folder.exists = true;
			throw error;
		});
		const made = makeFs(folder);
		made.fp.delete.mockRejectedValue(new Error("folder is locked"));
		return made;
	};

	it("still ends the clone with the clone's own error", async () => {
		const sp = new StorageProvider(new OperationRegistry(), null);
		const { fs } = failingClone(sp, new DefaultError("remote is gone"));

		const outcome = await sp.clone(fs, gitClone({ data: null }));

		expect(outcome).toMatchObject({ status: "error" });
		expect(outcome.status === "error" && outcome.error.message).toBe("remote is gone");
	});

	it("releases whoever waits for the clone to end", async () => {
		const operations = new OperationRegistry();
		const sp = new StorageProvider(operations, null);
		const { fs } = failingClone(sp, new DefaultError("remote is gone"));
		const settled = jest.fn();

		const cloning = sp.clone(fs, gitClone({ data: null }));
		operations.onSettled("clone", subject, settled);
		await cloning;

		expect(settled).toHaveBeenCalledTimes(1);
		expect(settled).toHaveBeenCalledWith(expect.objectContaining({ status: "error" }));
	});

	it("keeps the cloned folder and notifies the other listeners when one of them throws", async () => {
		const operations = new OperationRegistry();
		const sp = new StorageProvider(operations, null);
		const clone = defer();
		jest.spyOn(sp as never as QueueInternals, "_cloneStorageBasedOnType").mockReturnValue(clone.promise);
		const { fs, fp } = makeFs({ exists: false, files: [] });
		const notified = jest.fn();

		const cloning = sp.clone(fs, gitClone({ data: null }));
		operations.onSettled("clone", subject, () => {
			throw new Error("listener failed");
		});
		operations.onSettled("clone", subject, notified);
		clone.resolve();

		await expect(cloning).resolves.toEqual({ status: "done" });
		expect(fp.delete).not.toHaveBeenCalled();
		expect(notified).toHaveBeenCalledTimes(1);
	});
});

describe("StorageProvider runs a clone as an operation of the catalog", () => {
	let operations: OperationRegistry;
	let sp: StorageProvider;
	let saved: ReturnType<typeof makeSaved>;
	let git: { opts: Parameters<typeof GitStorage.clone>[0]; end: Deferred }[];
	let cancel: jest.SpyInstance;

	const operation = (kind: "clone" | "recover" = "clone"): OperationState => operations.find(kind, subject);

	beforeAll(() => XxHash.init());

	beforeEach(() => {
		runIn("tauri");
		operations = new OperationRegistry();
		sp = new StorageProvider(operations, null);
		saved = makeSaved();
		git = [];
		jest.spyOn(GitStorage, "clone").mockImplementation(async (opts) => {
			const end = defer();
			git.push({ opts, end });
			await end.promise;
		});
		cancel = jest.spyOn(GitStorage, "cancel").mockResolvedValue(undefined);
	});

	afterEach(() => {
		jest.restoreAllMocks();
		delete (globalThis as { window?: unknown }).window;
	});

	test("it is queued until a slot is free, and running from then on", async () => {
		const held = Array.from({ length: MAX_CONCURRENT }, () => defer());
		const slots = held.map((d, i) => takeSlot(sp, [], `held-${i}`, d));
		const { fs } = makeFs();

		void sp.clone(fs, gitClone());
		expect(operation()).toMatchObject({ status: "queued", progress: null, cancellable: false });
		await flush();
		expect(operation()).toMatchObject({ status: "queued", cancellable: false });
		expect(git).toHaveLength(0);

		held[0].resolve();
		await flush();

		expect(operation()).toMatchObject({ status: "running", progress: null, cancellable: true });
		expect(git).toHaveLength(1);
		for (const d of held) d.resolve();
		git[0].end.resolve();
		await Promise.all(slots);
	});

	test("what git reports is its progress, at once", async () => {
		void sp.clone(makeFs().fs, gitClone());
		await flush();

		git[0].opts.onProgress(receiving);

		expect(operation().progress).toEqual(receiving);
		git[0].end.resolve();
		await flush();
	});

	test("it is kept as done once the folder is cloned and the caller's finish ran", async () => {
		const onFinish = jest.fn(() => false);

		const cloning = sp.clone(makeFs().fs, gitClone({ onFinish }));
		await flush();
		git[0].end.resolve();

		await expect(cloning).resolves.toEqual({ status: "done" });
		expect(onFinish).toHaveBeenCalledWith(new Path("docs"), false);
		expect(operation()).toMatchObject({ status: "done", error: null, cancellable: false });
	});

	test("cancelling it stops the git call by its token, and it ends as cancelled with the folder left alone", async () => {
		const onFinish = jest.fn(() => false);
		const { fs, fp } = makeFs();
		const cloning = sp.clone(fs, gitClone({ onFinish }));
		await flush();

		expect(operations.cancel(operation().id)).toBe(true);
		await flush();
		expect(cancel).toHaveBeenCalledWith(git[0].opts.cancelToken, fs, new Path("docs"));
		git[0].end.reject(cancelledByGit());

		await expect(cloning).resolves.toEqual({ status: "cancelled" });
		expect(onFinish).toHaveBeenCalledWith(new Path("docs"), true);
		expect(operation()).toMatchObject({ status: "cancelled", error: null });
		expect(fp.delete).not.toHaveBeenCalled();
	});

	test("once the user cancelled it, a git call that then fails for another reason is still that cancel", async () => {
		const onFinish = jest.fn(() => true);
		const { fs, fp } = makeFs();
		const cloning = sp.clone(fs, gitClone({ onFinish }));
		await flush();

		operations.cancel(operation().id);
		git[0].end.reject(new Error("connection reset"));

		await expect(cloning).resolves.toEqual({ status: "cancelled" });
		expect(onFinish.mock.calls).toEqual([[new Path("docs"), true]]);
		expect(fp.delete).not.toHaveBeenCalled();
		expect(operation()).toMatchObject({ status: "cancelled", error: null });
	});

	test("a clone nobody asked to stop is an error even when git calls its failure a cancel", async () => {
		const onFinish = jest.fn(() => true);
		const failure = cancelledByGit();
		const cloning = sp.clone(makeFs().fs, gitClone({ onFinish }));
		await flush();
		git[0].end.reject(failure);

		await expect(cloning).resolves.toEqual({ status: "error", error: failure });
		expect(onFinish).not.toHaveBeenCalled();
		expect(operation()).toMatchObject({ status: "error" });
	});

	test("it ends as cancelled when the caller's finish says the clone is not to be kept", async () => {
		const cloning = sp.clone(makeFs().fs, gitClone({ onFinish: () => true }));
		await flush();
		git[0].end.resolve();

		await expect(cloning).resolves.toEqual({ status: "cancelled" });
		expect(operation()).toMatchObject({ status: "cancelled" });
	});

	test("a git failure stays on it as the error the card shows, and the caller gets the error itself", async () => {
		const failure = new GitError(
			GitErrorCode.CloneError,
			new Error("no network"),
			{ repositoryPath: "docs" },
			"clone",
		);
		const cloning = sp.clone(makeFs().fs, gitClone());
		await flush();
		git[0].end.reject(failure);

		await expect(cloning).resolves.toEqual({ status: "error", error: failure });
		expect(operation()).toMatchObject({
			status: "error",
			error: { type: failure.type, message: failure.message, props: { errorCode: GitErrorCode.CloneError } },
		});
	});

	test("any other failure is worded as a clone that could not be done, with its cause to show", async () => {
		const cloning = sp.clone(makeFs().fs, gitClone());
		await flush();
		git[0].end.reject(new Error("disk is full"));

		const outcome = await cloning;

		expect(outcome).toMatchObject({ status: "error", error: expect.any(DefaultError) });
		expect(operation().error).toMatchObject({
			message: t("git.clone.error.generic"),
			title: t("git.clone.error.cannot-clone"),
			props: { showCause: true },
			cause: { message: "disk is full" },
		});
	});

	test("a source that is not git has no percent to show and cannot be cancelled", async () => {
		const confluence = defer();
		Reflect.set(sp, "_cloneConfluenceStorage", () => confluence.promise);
		const data = { source: { sourceType: SourceType.confluenceCloud } } as never;

		void sp.clone(makeFs().fs, gitClone({ data }));
		await flush();

		expect(operation()).toMatchObject({
			status: "running",
			progress: { type: "download-no-progress" },
			cancellable: false,
		});
		confluence.resolve();
		await flush();
	});

	test("its folder is in the saved list for as long as it goes", async () => {
		const cloning = sp.clone(makeFs().fs, gitClone());
		await flush();

		expect(saved.ids()).toEqual([`${WORKSPACE}/docs`]);
		expect(sp.getSavedClonePaths(makeFs().fs).map((path) => path.value)).toEqual(["docs"]);

		git[0].end.resolve();
		await cloning;

		expect(saved.ids()).toEqual([]);
	});

	test("it is found by its folder while it goes, and the folder is free once it ended", async () => {
		const docs = new Path(`${WORKSPACE}/docs`);
		const cloning = sp.clone(makeFs().fs, gitClone());
		await flush();
		expect(sp.findGoingAt(docs)).toMatchObject({ kind: "clone", subject });

		git[0].end.resolve();
		await cloning;
		void sp.clone(makeFs().fs, gitClone({ out: new Path("elsewhere") }));
		await flush();

		expect(sp.findGoingAt(docs)).toBeNull();
		expect(sp.findGoingAt(new Path(`${WORKSPACE}/elsewhere`))).toMatchObject({ kind: "clone", subject });
		git[1].end.resolve();
		await flush();
	});

	test("a new clone replaces the outcome kept from the catalog's recovery", async () => {
		const repo = {
			absolutePath: new Path(`${WORKSPACE}/docs`),
			recover: () => Promise.reject(new Error("broken")),
		};
		await sp.recover(repo as never, subject, gitClone().data);
		expect(operation("recover")).toMatchObject({ status: "error" });

		void sp.clone(makeFs().fs, gitClone());

		expect(operation("recover")).toBeNull();
		expect(sp.findGoing(subject)).toMatchObject({ kind: "clone" });
		await flush();
		git[0].end.resolve();
		await flush();
		expect(sp.findGoing(subject)).toBeNull();
	});

	describe("a clone the network dropped", () => {
		const RETRY = { retries: 3, delayMs: 30 };
		const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
		const networkDrop = () =>
			new GitError(GitErrorCode.NetworkConntectionError, null, { repositoryPath: "docs" }, "clone");

		beforeEach(() => {
			sp = new StorageProvider(operations, null, RETRY);
		});

		test("waits for the server, removes what the attempt left and runs the same clone again", async () => {
			const folder = { exists: false, files: [] as string[] };
			const { fs, fp } = makeFs(folder);
			const onFinish = jest.fn(() => false);
			const cloning = sp.clone(fs, gitClone({ onFinish }));
			await flush();
			folder.exists = true;
			git[0].end.reject(networkDrop());
			await flush();

			expect(operation()).toMatchObject({
				status: "running",
				progress: { type: "waiting-server" },
				cancellable: true,
			});
			expect(fp.delete.mock.calls.map(([path]) => path.value)).toEqual(["docs"]);
			expect(git).toHaveLength(1);

			await pause(RETRY.delayMs * 2);
			expect(git).toHaveLength(2);
			expect(git[1].opts).toEqual(git[0].opts);
			git[1].end.resolve();

			await expect(cloning).resolves.toEqual({ status: "done" });
			expect(onFinish.mock.calls).toEqual([[new Path("docs"), false]]);
		});

		test("ends with the network's error once the last retry failed too", async () => {
			const cloning = sp.clone(makeFs().fs, gitClone());
			const failures = Array.from({ length: RETRY.retries + 1 }, networkDrop);
			for (const [attempt, failure] of failures.entries()) {
				while (git.length <= attempt) await pause(5);
				git[attempt].end.reject(failure);
			}

			await expect(cloning).resolves.toEqual({ status: "error", error: failures.at(-1) });
			expect(git).toHaveLength(RETRY.retries + 1);
			expect(operation()).toMatchObject({
				status: "error",
				error: { props: { errorCode: GitErrorCode.NetworkConntectionError } },
			});
		});

		test("does not retry what a retry would not fix", async () => {
			const failure = new GitError(GitErrorCode.NotAuthorizedError, null, { repositoryPath: "docs" }, "clone");
			const cloning = sp.clone(makeFs().fs, gitClone());
			await flush();
			git[0].end.reject(failure);

			await expect(cloning).resolves.toEqual({ status: "error", error: failure });
			await pause(RETRY.delayMs * 2);
			expect(git).toHaveLength(1);
		});

		test("a cancel during the pause ends it as cancelled with no attempt after it", async () => {
			const onFinish = jest.fn(() => false);
			const cloning = sp.clone(makeFs().fs, gitClone({ onFinish }));
			await flush();
			git[0].end.reject(networkDrop());
			await flush();

			expect(operations.cancel(operation().id)).toBe(true);

			await expect(cloning).resolves.toEqual({ status: "cancelled" });
			expect(onFinish.mock.calls).toEqual([[new Path("docs"), true]]);
			expect(cancel).not.toHaveBeenCalled();
			await pause(RETRY.delayMs * 2);
			expect(git).toHaveLength(1);
		});
	});

	describe("a recovery", () => {
		let recovering: { opts: RecoverOptions; end: Deferred };
		const repo = {
			absolutePath: new Path(`${WORKSPACE}/docs`),
			recover: (opts: RecoverOptions) => {
				recovering = { opts, end: defer() };
				return recovering.end.promise;
			},
		} as never as BrokenRepository;

		test("is an operation with no percent until git reports, and can be cancelled through the repository", async () => {
			const stop = jest.fn().mockResolvedValue(true);
			const recovery = sp.recover(repo, subject, gitClone().data);
			await flush();

			expect(operation("recover")).toMatchObject({
				status: "running",
				progress: { type: "download-no-progress" },
				cancellable: false,
			});

			recovering.opts.onCancellable(stop);
			recovering.opts.onProgress(receiving);
			expect(operation("recover")).toMatchObject({ progress: receiving, cancellable: true });

			operations.cancel(operation("recover").id);
			await flush();
			expect(stop).toHaveBeenCalledTimes(1);

			recovering.end.resolve();
			await recovery;
		});

		test("that the user cancelled ends as cancelled after the caller's finish, whatever git then failed with", async () => {
			const onFinish = jest.fn(() => false);
			const recovery = sp.recover(repo, subject, gitClone().data, onFinish);
			await flush();
			recovering.opts.onCancellable(async () => true);

			operations.cancel(operation("recover").id);
			recovering.end.reject(new Error("user cancelled operation"));

			await expect(recovery).resolves.toEqual({ status: "cancelled" });
			expect(onFinish.mock.calls).toEqual([[repo.absolutePath, true]]);
			expect(operation("recover")).toMatchObject({ status: "cancelled", error: null });
		});

		test("ends as done after the caller's finish, and keeps what it failed with", async () => {
			const onFinish = jest.fn(() => false);
			const recovery = sp.recover(repo, subject, gitClone().data, onFinish);
			await flush();
			recovering.end.resolve();

			await expect(recovery).resolves.toEqual({ status: "done" });
			expect(onFinish).toHaveBeenCalledWith(repo.absolutePath, false);

			const failure = new Error("failed to resolve address");
			const failed = sp.recover(repo, subject, gitClone().data);
			await flush();
			recovering.end.reject(failure);

			await expect(failed).resolves.toEqual({ status: "error", error: failure });
			expect(operation("recover").error).toMatchObject({ message: "failed to resolve address" });
		});
	});

	describe("a clone that outlived the page", () => {
		type Follow = { call: RunningOperation; report: (progress: RemoteProgress) => void; end: Deferred };
		let follows: Follow[];
		let mirrored: { descriptor: OperationDescriptor; silence: MirrorSilence }[];
		let removeCatalogByPath: jest.Mock;
		let workspace: Workspace;

		const entry = (props: CatalogProps = {}) =>
			({ name: "docs", basePath: new Path("docs"), props }) as CatalogEntry;
		const running = (kind: RunningOperation["kind"], folder = "docs"): RunningOperation[] => [
			{ id: 7, kind, repoPath: `${WORKSPACE}/${folder}` },
		];

		beforeEach(() => {
			follows = [];
			mirrored = [];
			removeCatalogByPath = jest.fn().mockResolvedValue(undefined);
			workspace = {
				path: () => WORKSPACE,
				getFileStructure: () => makeFs().fs,
				removeCatalogByPath,
			} as never;
			const mirror = {
				follow: (
					descriptor: OperationDescriptor,
					silence: MirrorSilence,
					onFailure?: (status: "error" | "cancelled") => Promise<void>,
				) => {
					mirrored.push({ descriptor, silence });
					operations.start(descriptor, async () => {
						await onFailure?.("error");
						throw silence.error();
					});
				},
			} as never as OperationMirror;
			sp = new StorageProvider(operations, mirror);
			jest.spyOn(GitStorage, "followRunningClone").mockImplementation(async (_fp, _path, call, report) => {
				const end = defer();
				follows.push({ call, report, end });
				await end.promise;
				return true;
			});
		});

		test("is followed from the desktop backend as the clone of its catalog, and can be cancelled", async () => {
			saved.save(`${WORKSPACE}/docs`);
			const docs = entry({ redirectOnClone: "/docs" });

			sp.reviveClone(workspace, docs, running("clone"));

			expect(docs.props).toEqual({ isCloning: true, redirectOnClone: "/docs" });
			expect(operation()).toMatchObject({ status: "running", cancellable: true });
			follows[0].report(receiving);
			expect(operation().progress).toEqual(receiving);

			operations.cancel(operation().id);
			await flush();
			expect(cancel).toHaveBeenCalledWith(7, expect.anything(), new Path("docs"));

			follows[0].end.resolve();
			await flush();
			expect(docs.props).toEqual({});
			expect(saved.ids()).toEqual([]);
			expect(removeCatalogByPath).not.toHaveBeenCalled();
		});

		test("a native clone cancelled before a page reload is adopted and ends as cancelled", async () => {
			const cloning = sp.clone(makeFs().fs, gitClone());
			await flush();
			operations.cancel(operation().id);
			expect(cancel).toHaveBeenCalledTimes(1);

			operations = new OperationRegistry();
			sp = new StorageProvider(operations, null);
			const docs = entry();
			sp.reviveClone(workspace, docs, running("clone"));
			expect(operation()).toMatchObject({ status: "running", cancellable: true });

			const failure = getGitError(new LibGit2Error("clone", "clone aborted", 1, 26, 7, "clone"), {}, "clone");
			follows[0].end.reject(failure);
			git[0].end.reject(failure);
			await flush();

			await expect(cloning).resolves.toEqual({ status: "cancelled" });
			expect(operation()).toMatchObject({ status: "cancelled", error: null });
			expect(cancel).toHaveBeenCalledTimes(1);
			expect(removeCatalogByPath.mock.calls).toEqual([[new Path("docs"), false]]);
			expect(docs.props).toEqual({});
			expect(saved.ids()).toEqual([]);
		});

		test("takes its catalog away when it ends: from disk too after a failure, the entry alone after a cancel", async () => {
			const ends: [Error, boolean][] = [
				[new GitError(GitErrorCode.CloneError, new Error("no network"), {}, "clone"), true],
				[cancelledByGit(), false],
			];

			for (const [failure, deleteFromFs] of ends) {
				removeCatalogByPath.mockClear();
				saved.save(`${WORKSPACE}/docs`);
				sp.reviveClone(workspace, entry(), running("clone"));
				follows.at(-1).end.reject(failure);
				await flush();

				expect(removeCatalogByPath.mock.calls).toEqual([[new Path("docs"), deleteFromFs]]);
			}
		});

		test("a revived clone keeps its folder busy until its failed clone has been removed", async () => {
			const removing = defer();
			removeCatalogByPath.mockReturnValue(removing.promise);
			saved.save(`${WORKSPACE}/docs`);
			const docs = entry();
			sp.reviveClone(workspace, docs, running("clone"));
			const settled = jest.fn();
			sp.onSettled(operation(), settled);
			follows[0].end.reject(new Error("clone failed"));
			try {
				await flush();
				expect(removeCatalogByPath).toHaveBeenCalledWith(new Path("docs"), true);
				expect(sp.findGoingAt(new Path(`${WORKSPACE}/docs`))).not.toBeNull();
				expect(operations.cancel(operation().id)).toBe(false);
				expect(docs.props.isCloning).toBe(true);
				expect(settled).not.toHaveBeenCalled();
			} finally {
				removing.resolve();
				await flush();
			}
			expect(sp.findGoingAt(new Path(`${WORKSPACE}/docs`))).toBeNull();
			expect(docs.props).toEqual({});
			expect(settled).toHaveBeenCalledTimes(1);
		});

		test("a failed cleanup releases the revived clone and reports its failure", async () => {
			removeCatalogByPath.mockRejectedValue(new Error("cannot remove clone folder"));
			saved.save(`${WORKSPACE}/docs`);
			const docs = entry();
			sp.reviveClone(workspace, docs, running("clone"));
			follows[0].end.reject(new Error("clone failed"));
			await flush();

			expect(sp.findGoingAt(new Path(`${WORKSPACE}/docs`))).toBeNull();
			expect(docs.props).toEqual({});
			expect(operation()).toMatchObject({ status: "error", error: { message: "cannot remove clone folder" } });
		});

		test("a recovery found running is followed as the recovery, and never takes the catalog away", async () => {
			const docs = entry();

			sp.reviveClone(workspace, docs, running("recover"));

			expect(docs.props).toEqual({ isCloning: true });
			expect(operation("recover")).toMatchObject({ status: "running", cancellable: true });
			follows[0].end.reject(new Error("failed to resolve address"));
			await flush();

			expect(operation("recover")).toMatchObject({ status: "error" });
			expect(docs.props).toEqual({});
			expect(removeCatalogByPath).not.toHaveBeenCalled();
		});

		test("is forgotten on desktop when the backend no longer runs it", () => {
			saved.save(`${WORKSPACE}/docs`, `${WORKSPACE}/other`);
			const docs = entry();

			sp.reviveClone(workspace, docs, running("clone", "other"));

			expect(docs.props).toEqual({});
			expect(operation()).toBeNull();
			expect(saved.ids()).toEqual([`${WORKSPACE}/other`]);
		});

		test("is followed through the mirror in a browser tab, with no cancel, and fails with its catalog when the tab is silent", async () => {
			runIn("web");
			saved.save(`${WORKSPACE}/docs`);
			const docs = entry();

			sp.reviveClone(workspace, docs, []);

			expect(docs.props).toEqual({ isCloning: true, cloneCancelDisabled: true });
			expect(mirrored).toEqual([
				{
					descriptor: { kind: "clone", subject, keepOutcome: true },
					silence: expect.objectContaining({ ms: 3000 }),
				},
			]);
			await flush();

			expect(operation().error).toMatchObject({
				message: "Clone progress event waiting timed out (6000ms)",
				props: { errorCode: GitErrorCode.CloneError },
			});
			expect(docs.props).toEqual({});
			expect(saved.ids()).toEqual([]);
			expect(removeCatalogByPath.mock.calls).toEqual([[new Path("docs"), true]]);
		});

		/** Two tabs of one browser: each has its own operations, and its mirror hears only the other one. */
		const openTabs = (stop: AbortSignal) => {
			const listeners: ((event: MessageEvent<OperationState>) => void)[][] = [[], []];
			return [0, 1].map((own) => {
				const registry = new OperationRegistry();
				const channel = {
					postMessage: (data: OperationState) => {
						for (const hear of listeners[1 - own]) hear({ data: structuredClone(data) } as MessageEvent);
					},
					addEventListener: (_: string, hear: (event: MessageEvent<OperationState>) => void) =>
						listeners[own].push(hear),
				} as MirrorChannel;
				const mirror = new OperationMirror(registry, channel, CLONE_KINDS);
				mirror.start(stop);
				return { registry, mirror };
			});
		};

		test("that another tab runs is shown here as that tab reports it, to its end", async () => {
			runIn("web");
			const stopMirrors = new AbortController();
			const [cloningTab, watchingTab] = openTabs(stopMirrors.signal).map((tab) => ({
				...tab,
				sp: new StorageProvider(tab.registry, tab.mirror),
			}));
			const cloning = cloningTab.sp.clone(makeFs().fs, gitClone());
			await flush();
			const docs = entry();

			watchingTab.sp.reviveClone(workspace, docs, []);
			git[0].opts.onProgress(receiving);
			await flush();

			expect(watchingTab.registry.find("clone", subject)).toMatchObject({
				status: "running",
				progress: receiving,
				cancellable: false,
			});
			expect(docs.props).toEqual({ isCloning: true, cloneCancelDisabled: true });

			git[0].end.resolve();
			await cloning;
			await flush();

			expect(watchingTab.registry.find("clone", subject)).toMatchObject({ status: "done" });
			expect(docs.props).toEqual({});
			expect(removeCatalogByPath).not.toHaveBeenCalled();
			stopMirrors.abort();
		});

		test("a mirrored clone settles only after removing its partial folder", async () => {
			runIn("web");
			const stopMirrors = new AbortController();
			const [cloningTab, watchingTab] = openTabs(stopMirrors.signal).map((tab) => ({
				...tab,
				sp: new StorageProvider(tab.registry, tab.mirror),
			}));
			const removing = defer();
			removeCatalogByPath.mockReturnValue(removing.promise);
			const cloning = cloningTab.sp.clone(makeFs().fs, gitClone());
			await flush();
			const docs = entry();
			watchingTab.sp.reviveClone(workspace, docs, []);
			const settled = jest.fn();
			watchingTab.sp.onSettled(watchingTab.registry.find("clone", subject), settled);
			git[0].end.reject(new Error("clone failed"));
			try {
				await cloning;
				await flush();
				expect(removeCatalogByPath).toHaveBeenCalledWith(new Path("docs"), true);
				expect(watchingTab.sp.findGoingAt(new Path(`${WORKSPACE}/docs`))).not.toBeNull();
				expect(docs.props.isCloning).toBe(true);
				expect(settled).not.toHaveBeenCalled();
			} finally {
				removing.resolve();
				await flush();
				stopMirrors.abort();
			}
			expect(watchingTab.sp.findGoingAt(new Path(`${WORKSPACE}/docs`))).toBeNull();
			expect(docs.props).toEqual({});
			expect(settled).toHaveBeenCalledTimes(1);
		});

		test("that another tab runs into a folder is found in the folder after the catalog there got another name", async () => {
			runIn("web");
			const TOOLS = new Path(".workspace/tools");
			const toolsA = cloneSubject(WORKSPACE, "tools-a");
			const stopMirrors = new AbortController();
			const [cloningTab, watchingTab] = openTabs(stopMirrors.signal).map(
				(tab) => new RepositoryProvider(null, tab.registry, new ApplicationCache(), tab.mirror),
			);
			const catalogRegistry = new CatalogRegistry();
			catalogRegistry.register({ path: TOOLS, name: "tools-a" });
			const { fs, fp } = makeFs();
			const WorkspaceClass = Workspace as unknown as new (...args: unknown[]) => Workspace;
			const watching = new WorkspaceClass(WORKSPACE, null, { catalogRegistry, fp }, watchingTab, null);

			const cloning = cloningTab.clone(fs, TOOLS, toolsA, gitClone().data);
			await flush();
			watchingTab.reviveClone(watching, { name: "tools-a", basePath: TOOLS, props: {} } as CatalogEntry, []);
			await flush();
			expect(watching.goingCloneAt(TOOLS)).toMatchObject({ kind: "clone", subject: toolsA });

			catalogRegistry.unregister(TOOLS);
			catalogRegistry.register({ path: TOOLS, name: "tools-b" });

			expect(watching.goingCloneAt(TOOLS)).toMatchObject({ kind: "clone", subject: toolsA });

			git[0].end.resolve();
			await cloning;
			await flush();
			expect(watching.goingCloneAt(TOOLS)).toBeNull();
			stopMirrors.abort();
		});

		test("that this page itself runs is marked on a new entry with the cancel disabled, and not started again", async () => {
			runIn("web");
			const cloning = sp.clone(makeFs().fs, gitClone());
			await flush();
			const { id } = operation();
			const docs = entry();

			sp.reviveClone(workspace, docs, []);

			expect(docs.props).toEqual({ isCloning: true, cloneCancelDisabled: true });
			expect(operation().id).toBe(id);
			expect(mirrored).toEqual([]);

			git[0].end.resolve();
			await cloning;
			expect(docs.props).toEqual({});
		});

		test("an owned clone cleans up its own failure without a second removal by its revived entry", async () => {
			runIn("web");
			const cloning = sp.clone(makeFs().fs, gitClone());
			await flush();
			const docs = entry();
			sp.reviveClone(workspace, docs, []);
			git[0].end.reject(new Error("clone failed"));
			await cloning;
			await flush();

			expect(docs.props).toEqual({});
			expect(removeCatalogByPath).not.toHaveBeenCalled();
		});

		test("an owned clone cancelled after a workspace refresh keeps its files and drops the revived entry", async () => {
			runIn("web");
			const cloning = sp.clone(makeFs().fs, gitClone());
			await flush();
			const docs = entry();
			sp.reviveClone(workspace, docs, []);
			expect(operations.cancel(operation().id)).toBe(true);
			git[0].end.reject(cancelledByGit());
			await expect(cloning).resolves.toEqual({ status: "cancelled" });
			await flush();

			expect(docs.props).toEqual({});
			expect(removeCatalogByPath).toHaveBeenCalledWith(new Path("docs"), false);
		});

		test("leaves alone an entry with no saved clone and one that is cloning already", () => {
			const plain = entry();
			sp.reviveClone(workspace, plain, []);
			expect(plain.props).toEqual({});

			saved.save(`${WORKSPACE}/docs`);
			const cloning = entry({ isCloning: true });
			sp.reviveClone(workspace, cloning, running("clone"));
			expect(cloning.props).toEqual({ isCloning: true });
			expect(operation()).toBeNull();
		});
	});
});
