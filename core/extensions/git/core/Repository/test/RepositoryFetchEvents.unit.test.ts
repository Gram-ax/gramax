/**
 * @jest-environment node
 */

import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import ApplicationCache from "@app/cache/ApplicationCache";
import * as env from "@app/resolveModule/env";
import type { EventArgs, UnsubscribeToken } from "@core/Event/EventEmitter";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import getGitErrorText from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import LibGit2Commands from "@ext/git/core/GitCommands/LibGit2Commands";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import BareRepository from "@ext/git/core/Repository/BareRepository";
import type Repository from "@ext/git/core/Repository/Repository";
import type { RepositoryEvents } from "@ext/git/core/Repository/Repository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import { TEST_GIT_FIXTURES_PATH } from "@ext/git/test/testGitFixturesPath";
import * as otel from "@ext/loggers/opentelemetry";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import GitTreeFileProvider from "@ext/versioning/GitTreeFileProvider";
import { existsSync, rmSync, writeFileSync } from "fs";
import { join } from "path";

type FetchEvent = EventArgs<RepositoryEvents, "fetch">;

setFlagsFromString("--expose-gc");
const collectGarbage = runInNewContext("gc") as () => void;

const REPO_NAME = "remoteRep_fetch_events_for_test";
const CLONE_NAME = "remoteRep_fetch_events_clone_for_test";
const REMOTE_URL = "http://localhost:8174/remoteRep.git";
const repoPath = new Path(REPO_NAME);
const clonePath = new Path(CLONE_NAME);
const dfp = new DiskFileProvider(TEST_GIT_FIXTURES_PATH);

const source: GitSourceData = {
	sourceType: SourceType.git,
	userEmail: "test-email@email.com",
	userName: "test user",
	domain: "http://localhost:8174",
	token: "",
};

let git: GitCommands;
let fp: MountFileProvider;
let repo: Repository;
let received: FetchEvent[];
let token: UnsubscribeToken;

const listen = (target: Repository) => {
	repo = target;
	received = [];
	token = repo.events.on("fetch", (event) => {
		received.push(event);
	});
};

const summary = () => received.map(({ repo: from, ...rest }) => ({ fromRepo: from === repo, ...rest }));

// Moves a ref back one commit, as if the remote had gained that commit since the last fetch.
const rewind = async (gitDir: string, ref: string, shorthand: string) => {
	const head = await git.getCommitHash(shorthand);
	const parent = await git.getParentCommit(head);
	writeFileSync(join(TEST_GIT_FIXTURES_PATH, gitDir, ref), `${parent}\n`);
	await RepositoryProvider.resetRepo();
	expect((await git.getCommitHash(shorthand)).toString()).toBe(parent.toString());
	return head;
};

// The node binding wants every clone option spelled out; a null branch is the default-branch clone the app does.
const cloneRemote = (isBare: boolean) =>
	new GitCommands(dfp, clonePath).clone(REMOTE_URL, source, 0, {
		branch: null,
		isBare,
		allowNonEmptyDir: false,
		skipLfsPull: false,
	});

// The workspace file provider as FSCatalogEntryAttachGit leaves it: a bare catalog's own path is its git tree.
const openRepository = (path: Path, isBare: boolean): Repository => {
	fp = MountFileProvider.fromDefault(new Path(TEST_GIT_FIXTURES_PATH));
	const tree = new GitTreeFileProvider(new GitCommands(fp.default(), path));
	fp.mount(isBare ? path : GitTreeFileProvider.scoped(path, null), tree);

	const gvc = new GitVersionControl(path, fp);
	const storage = new GitStorage(path, fp);
	return isBare
		? new BareRepository(path, fp, gvc, storage, new ApplicationCache())
		: new WorkdirRepository(path, fp, gvc, storage, new ApplicationCache());
};

const replaceStorage = () => {
	const storage = new GitStorage(repoPath, fp);
	repo.update(repoPath, repo.gvc, storage, fp);
	return storage;
};

const rewindRemoteHead = () => rewind(`${REPO_NAME}/.git`, "refs/remotes/origin/master", "origin/master");

describe("Repository fetch event", () => {
	beforeEach(async () => {
		// A run killed before its cleanup leaves the copies behind, and every later copy would fail on them.
		for (const name of [REPO_NAME, CLONE_NAME])
			rmSync(join(TEST_GIT_FIXTURES_PATH, name), { recursive: true, force: true });
		await RepositoryProvider.resetRepo();
		await dfp.copy(new Path("remoteRep_local_no_submodules"), repoPath);
		git = new GitCommands(dfp, repoPath);
		const workdir = openRepository(repoPath, false);
		await workdir.storage.fetch(source);
		listen(workdir);
	});

	afterEach(async () => {
		try {
			// No repository listens when the setup failed before `listen`.
			repo?.events.off(token);
			repo = undefined;
			jest.restoreAllMocks();
			await RepositoryProvider.resetRepo();
		} finally {
			await dfp.delete(repoPath);
			await dfp.delete(clonePath);
		}
	});

	test("a fetch that brings nothing new reports the remote head unchanged", async () => {
		await repo.storage.fetch(source);

		expect(summary()).toEqual([{ fromRepo: true, force: false, remoteHeadChanged: false }]);
	});

	test("a fetch that moves the default branch reports the remote head changed", async () => {
		const remoteHead = await rewindRemoteHead();

		await repo.storage.fetch(source);

		expect(summary()).toEqual([{ fromRepo: true, force: false, remoteHeadChanged: true }]);
		expect((await git.getCommitHash("origin/master")).toString()).toBe(remoteHead.toString());
	});

	test("a failed fetch is reported with its error as plain text and still thrown", async () => {
		await git.setConfigVal("remote.origin.url", { kind: "str", val: "http://localhost:8174/missingRep.git" });
		await RepositoryProvider.resetRepo();

		const thrown: Error = await repo.storage.fetch(source).then(
			() => null,
			(e: Error) => e,
		);

		expect(thrown).toBeInstanceOf(GitError);
		const [event] = summary();
		expect(summary()).toEqual([
			{
				fromRepo: true,
				force: false,
				error: event.error,
				code: GitErrorCode.RemoteRepositoryNotFoundError,
				remoteHeadChanged: false,
			},
		]);
		expect(event.error).toBe(getGitErrorText(thrown, ""));
		expect(event.error).toContain("localhost:8174/missingRep.git");
		expect(event.error).not.toMatch(/<|Args|test-email/);
	});

	test("after the storage is replaced, fetches of the new storage arrive once and the old one is let go", async () => {
		const oldStorage = repo.storage;
		const newStorage = replaceStorage();
		await rewindRemoteHead();

		await newStorage.fetch(source);
		await oldStorage.fetch(source);

		expect(summary()).toEqual([{ fromRepo: true, force: false, remoteHeadChanged: true }]);
	});

	test("a fetch that moves the remote head and then fails reports the move with its error, once", async () => {
		const fetchRefs = LibGit2Commands.prototype.fetch;
		jest.spyOn(LibGit2Commands.prototype, "fetch").mockImplementationOnce(async function (
			this: LibGit2Commands,
			...args: Parameters<LibGit2Commands["fetch"]>
		) {
			await fetchRefs.apply(this, args);
			throw new LibGit2Error("git (fetch, 1, 34, 0)", "failed to pull lfs objects", 1, 34, 0, "fetch");
		});
		await rewindRemoteHead();

		await expect(repo.storage.fetch(source)).rejects.toBeInstanceOf(GitError);
		await repo.storage.fetch(source);

		expect(summary().map(({ error, remoteHeadChanged }) => [!!error, remoteHeadChanged])).toEqual([
			[true, true],
			[false, false],
		]);
	});

	test("the storage keeps forwarding once the emitter sheds listeners whose tokens were collected", async () => {
		const storage = replaceStorage();
		await new Promise((done) => setImmediate(done));
		collectGarbage();
		// Subscribing is what makes the emitter drop listeners whose tokens are gone.
		const commands = Reflect.get(storage, "_gitRepository") as GitCommands;
		const another = commands.events.on("fetch", () => {});

		await storage.fetch(source);

		commands.events.off(another);
		expect(summary()).toEqual([{ fromRepo: true, force: false, remoteHeadChanged: false }]);
	});

	describe("a listener that throws", () => {
		beforeEach(() => {
			repo.events.on("fetch", () => {
				throw new Error("listener failed");
			});
		});

		test("does not fail a successful fetch", async () => {
			await expect(repo.storage.fetch(source)).resolves.toBeUndefined();
			expect(summary()).toEqual([{ fromRepo: true, force: false, remoteHeadChanged: false }]);
		});

		test("does not replace the git error of a failed fetch", async () => {
			await git.setConfigVal("remote.origin.url", { kind: "str", val: "http://localhost:8174/missingRep.git" });
			await RepositoryProvider.resetRepo();

			await expect(repo.storage.fetch(source)).rejects.toBeInstanceOf(GitError);
		});
	});

	describe("the default branch", () => {
		let askRemote: jest.SpyInstance;

		beforeEach(() => {
			askRemote = jest.spyOn(LibGit2Commands.prototype, "getDefaultBranch");
		});

		const removeRecord = () => rmSync(join(TEST_GIT_FIXTURES_PATH, REPO_NAME, ".git/refs/remotes/origin/HEAD"));

		test("is known without asking the remote, even with no local branch of that name", async () => {
			await git.createNewBranch("feature");
			await git.deleteBranch("master");
			const fresh = replaceStorage();
			await rewindRemoteHead();

			await fresh.fetch(source);

			expect(summary()).toEqual([{ fromRepo: true, force: false, remoteHeadChanged: true }]);
			expect(askRemote).not.toHaveBeenCalled();
		});

		test("is asked from the remote once when clone left no record, as for a catalog published from here", async () => {
			removeRecord();
			const fresh = replaceStorage();

			await rewindRemoteHead();
			await fresh.fetch(source);
			await rewindRemoteHead();
			await fresh.fetch(source);

			expect(summary()).toEqual([
				{ fromRepo: true, force: false, remoteHeadChanged: true },
				{ fromRepo: true, force: false, remoteHeadChanged: true },
			]);
			expect(askRemote).toHaveBeenCalledTimes(1);
		});

		test("is asked from the remote when the record points to a branch that is gone", async () => {
			writeFileSync(
				join(TEST_GIT_FIXTURES_PATH, REPO_NAME, ".git/refs/remotes/origin/HEAD"),
				"ref: refs/remotes/origin/renamed\n",
			);
			const fresh = replaceStorage();
			await rewindRemoteHead();

			await fresh.fetch(source);

			expect(summary()).toEqual([{ fromRepo: true, force: false, remoteHeadChanged: true }]);
			expect(askRemote).toHaveBeenCalledTimes(1);
		});

		test("that the remote does not tell never reports a change, and is asked once per successful fetch", async () => {
			removeRecord();
			askRemote.mockResolvedValue(null);
			const fresh = replaceStorage();

			await rewindRemoteHead();
			await fresh.fetch(source);
			await rewindRemoteHead();
			await fresh.fetch(source);

			expect(summary()).toEqual([
				{ fromRepo: true, force: false, remoteHeadChanged: false },
				{ fromRepo: true, force: false, remoteHeadChanged: false },
			]);
			expect(askRemote).toHaveBeenCalledTimes(2);
		});

		test("is asked only after a fetch succeeds, and a move made while it had no answer is still reported", async () => {
			removeRecord();
			askRemote.mockResolvedValueOnce(null);
			const fresh = replaceStorage();

			await git.setConfigVal("remote.origin.url", { kind: "str", val: "http://localhost:8174/missingRep.git" });
			await RepositoryProvider.resetRepo();
			await expect(fresh.fetch(source)).rejects.toBeInstanceOf(GitError);
			await expect(fresh.fetch(source)).rejects.toBeInstanceOf(GitError);
			expect(askRemote).not.toHaveBeenCalled();

			await git.setConfigVal("remote.origin.url", { kind: "str", val: REMOTE_URL });
			await RepositoryProvider.resetRepo();
			await fresh.fetch(source);
			expect(askRemote).toHaveBeenCalledTimes(1);

			await rewindRemoteHead();
			await fresh.fetch(source);

			expect(askRemote).toHaveBeenCalledTimes(2);
			expect(summary().map(({ remoteHeadChanged }) => remoteHeadChanged)).toEqual([false, false, false, true]);
		});

		test("whose lookup errors, as without a local branch of that name, is not asked again", async () => {
			removeRecord();
			await git.createNewBranch("feature");
			await git.deleteBranch("master");
			const fresh = replaceStorage();

			await fresh.fetch(source);
			await rewindRemoteHead();
			await fresh.fetch(source);

			expect(askRemote).toHaveBeenCalledTimes(1);
			await expect(askRemote.mock.results[0].value).rejects.toBeInstanceOf(LibGit2Error);
			expect(summary().map(({ remoteHeadChanged }) => remoteHeadChanged)).toEqual([false, false]);
		});

		test("a remote query that fails is logged by its libgit2 reason, without the call arguments", async () => {
			removeRecord();
			const logged = jest.spyOn(otel, "addEvent");
			askRemote.mockRejectedValue(
				new LibGit2Error("git (default_branch, 1, 12, 0)", "remote went away", 1, 12, 0, "default_branch", {
					repoPath: "/workspace/catalog",
					creds: { authorEmail: "jane@example.com" },
				}),
			);

			await replaceStorage().fetch(source);

			expect(logged).toHaveBeenCalledWith("default-branch-unresolved", otel.Level.Internal, {
				error: "remote went away",
			});
		});

		test("a file provider that cannot reach the disk leaves the record unread instead of breaking fetches", async () => {
			const unmounted = new MountFileProvider(new Path(TEST_GIT_FIXTURES_PATH));
			const storage = new GitStorage(repoPath, unmounted);
			repo.update(repoPath, repo.gvc, storage, unmounted);
			await rewindRemoteHead();

			await storage.fetch(source);

			expect(summary()).toEqual([{ fromRepo: true, force: false, remoteHeadChanged: true }]);
		});

		test("is never asked from the remote on web, where the query does not return", async () => {
			removeRecord();
			askRemote.mockImplementation(() => new Promise(() => {}));
			jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("web");
			const fresh = replaceStorage();
			await rewindRemoteHead();

			await fresh.fetch(source);

			expect(summary()).toEqual([{ fromRepo: true, force: false, remoteHeadChanged: false }]);
			expect(askRemote).not.toHaveBeenCalled();
		});

		test("is recorded by a clone, so a clone reports the moves too", async () => {
			await cloneRemote(false);
			expect(existsSync(join(TEST_GIT_FIXTURES_PATH, CLONE_NAME, ".git/refs/remotes/origin/HEAD"))).toBe(true);
			git = new GitCommands(dfp, clonePath);
			repo.events.off(token);
			listen(openRepository(clonePath, false));
			await rewind(`${CLONE_NAME}/.git`, "refs/remotes/origin/master", "origin/master");

			await repo.storage.fetch(source);

			expect(summary()).toEqual([{ fromRepo: true, force: false, remoteHeadChanged: true }]);
			expect(askRemote).not.toHaveBeenCalled();
		});
	});

	test("a force fetch of a bare repository reports the move of its local default branch, known from the clone's record", async () => {
		const askRemote = jest.spyOn(LibGit2Commands.prototype, "getDefaultBranch");
		await cloneRemote(true);
		git = new GitCommands(dfp, clonePath);
		repo.events.off(token);
		listen(openRepository(clonePath, true));
		await rewind(`${CLONE_NAME}/.git`, "refs/heads/master", "master");

		await repo.storage.fetch(source, true);

		expect(summary()).toEqual([{ fromRepo: true, force: true, remoteHeadChanged: true }]);
		expect(askRemote).not.toHaveBeenCalled();
	});
});
