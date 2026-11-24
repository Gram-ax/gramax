/**
 * @jest-environment node
 */

/**
 * A pull writes the working copy before the index and HEAD, so one that dies in between — a closed tab,
 * an I/O error from the browser's file system, a lock that cannot be taken — leaves the incoming files
 * on disk with nothing pointing at them. The browser reads changes from the index alone, so the user
 * saw nothing; every later pull refused to write over them, and resolving a conflict staged them as the
 * user's own changes, to be published to everyone else (NM-3).
 */

import { execSync } from "node:child_process";
import ApplicationCache from "@app/cache/ApplicationCache";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import Repository from "@ext/git/core/Repository/Repository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import fs from "fs";
import nodePath from "path";

const data = FileRepository.sourceData;

const EDITED = "edited.md";
const EDIT = "the user's own edit\n";

let fr: FileRepository;
let rep: WorkdirRepository;

const git = (cwd: string, args: string) => execSync(`git ${args}`, { cwd, stdio: "pipe" }).toString().trim();

const writeIn = (root: string, path: string, content: string) => {
	fs.mkdirSync(nodePath.dirname(`${root}/${path}`), { recursive: true });
	fs.writeFileSync(`${root}/${path}`, content);
};

/** Another user's commit, pushed with plain git. */
const pushFromOther = (change: (root: string) => void) => {
	git(fr.secondPath, "pull -q --no-rebase");
	change(fr.secondPath);
	git(fr.secondPath, "add -A");
	git(fr.secondPath, "-c user.name=Other -c user.email=other@test.com commit -qm other");
	git(fr.secondPath, "push -q");
};

/** An edit the way the browser makes it: written, then staged. */
const editLocally = async (path: string, content: string) => {
	writeIn(fr.firstPath, path, content);
	await rep.gvc.add([new Path(path)]);
};

/** Every difference git sees, the untracked files included — not just the index the browser reads. */
const porcelain = () => git(fr.firstPath, "status --porcelain --untracked-files=all").split("\n").filter(Boolean);

/** The next pull fetches, writes the incoming files and dies before the index and HEAD follow. */
const dieInCheckout = (then: () => Promise<never>) =>
	jest.spyOn(GitStorage.prototype, "pull").mockImplementationOnce(async () => {
		git(fr.firstPath, "fetch -q");
		const incoming = git(fr.firstPath, "diff --name-status --no-renames HEAD origin/master").split("\n");
		for (const [status, path] of incoming.map((line) => line.split("\t"))) {
			if (status === "D") fs.rmSync(`${fr.firstPath}/${path}`);
			else writeIn(fr.firstPath, path, `${git(fr.firstPath, `show origin/master:${path}`)}\n`);
		}
		return then();
	});

/** The browser's stash: the index is the list of changes, nothing walks the working copy. */
const useBrowserStash = () =>
	jest.spyOn(Repository.prototype, "stash").mockImplementation(async function (this: Repository) {
		if (!(await this.gvc.getChanges("index")).length) return null;
		return this.gvc.stash(false);
	});

const reopen = async () => {
	await RepositoryProvider.resetRepo();
	const dfp = new DiskFileProvider(new Path(__dirname));
	const path = new Path("FILE_WORKDIR1");
	const reopened = new WorkdirRepository(
		path,
		dfp,
		new GitVersionControl(path, dfp),
		new GitStorage(path, dfp),
		new ApplicationCache(),
	);
	await reopened.getState();
	return reopened;
};

describe("a pull that dies halfway", () => {
	beforeEach(() => {
		fr = new FileRepository(__dirname);
		({ firstInstance: rep } = fr.create());
		pushFromOther((root) => {
			writeIn(root, EDITED, "base\n");
			writeIn(root, "templates/contracts.md", "contracts\n");
			writeIn(root, "templates/analytics.md", "analytics\n");
		});
		git(fr.firstPath, "pull -q");

		useBrowserStash();
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		await RepositoryProvider.resetRepo();
		fr.clear();
		fr = null;
	});

	test("leaves nothing of the incoming commit behind, and the next sync goes through", async () => {
		await editLocally(EDITED, EDIT);
		pushFromOther((root) => git(root, "mv templates comment-templates"));
		dieInCheckout(() => Promise.reject(new Error("I/O error")));

		await expect(rep.sync({ data })).rejects.toThrow("I/O error");
		expect(porcelain()).toEqual([`M  ${EDITED}`]);

		await rep.sync({ data });
		expect(git(fr.firstPath, "rev-parse HEAD")).toBe(git(fr.barePath, "rev-parse master"));
		expect(porcelain()).toEqual([`M  ${EDITED}`]);
	});

	test("leaves nothing behind when the checkout finished and moving HEAD is what failed", async () => {
		await editLocally(EDITED, EDIT);
		pushFromOther((root) => git(root, "mv templates comment-templates"));
		jest.spyOn(GitStorage.prototype, "pull").mockImplementationOnce(async () => {
			git(fr.firstPath, "fetch -q");
			git(fr.firstPath, "read-tree -m -u HEAD origin/master");
			throw new Error("failed to lock HEAD");
		});

		await expect(rep.sync({ data })).rejects.toThrow("failed to lock HEAD");
		expect(porcelain()).toEqual([`M  ${EDITED}`]);
	});

	test("a session opened after the tab was closed mid-pull finds only the user's edit", async () => {
		await editLocally(EDITED, EDIT);
		pushFromOther((root) => git(root, "mv templates comment-templates"));
		const state = await rep.getState();
		const head = await rep.gvc.getHeadCommit();
		const stash = await rep.stash();
		await state.saveState({
			value: "syncing",
			data: { stashHash: stash.toString(), commitHeadBefore: head.toString() },
		});
		const closed = new Error("tab closed");
		dieInCheckout(() => Promise.reject(closed));
		// Leave the interrupted sync's files/state, without a still-live sync holding its path lock.
		await expect(rep.storage.pull(data)).rejects.toBe(closed);

		const reopened = await reopen();

		expect(porcelain()).toEqual([`M  ${EDITED}`]);
		expect((await reopened.getState()).inner.value).toBe("default");
	});

	test("keeps a file of the user's own at a path the pull brings in", async () => {
		writeIn(fr.firstPath, "templates/new.md", "mine\n");
		pushFromOther((root) => writeIn(root, "templates/new.md", "theirs\n"));

		await expect(rep.sync({ data })).rejects.toThrow();

		expect(fs.readFileSync(`${fr.firstPath}/templates/new.md`, "utf-8")).toBe("mine\n");
	});
});

describe("resolving a conflict", () => {
	const JUNK = "left-on-disk.md";

	beforeEach(() => {
		fr = new FileRepository(__dirname);
		({ firstInstance: rep } = fr.create());
		pushFromOther((root) => writeIn(root, EDITED, "base\n"));
		git(fr.firstPath, "pull -q");
		writeIn(fr.firstPath, JUNK, "nobody staged this\n");
		useBrowserStash();
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		await RepositoryProvider.resetRepo();
		fr.clear();
		fr = null;
	});

	const resolveWithOwnSide = async () => {
		const state = await rep.getState();
		await state.resolveMerge([{ path: EDITED, content: EDIT }], data);
	};

	test("of a stash stages the conflicted file and nothing else", async () => {
		await editLocally(EDITED, EDIT);
		pushFromOther((root) => writeIn(root, EDITED, "theirs\n"));

		await rep.sync({ data });
		expect((await rep.getState()).inner.value).toBe("stashConflict");
		await resolveWithOwnSide();

		expect((await rep.gvc.getChanges("index")).map((change) => change.path.value)).toEqual([EDITED]);
		expect(porcelain()).toContain(`?? ${JUNK}`);
	});

	test("of a merge leaves everything else out of the merge commit", async () => {
		jest.spyOn(GitStorage.prototype, "push").mockResolvedValue();
		await editLocally(EDITED, EDIT);
		await rep.gvc.commit("local", data, null, [new Path(EDITED)]);
		pushFromOther((root) => writeIn(root, EDITED, "theirs\n"));

		await rep.sync({ data });
		expect((await rep.getState()).inner.value).toBe("mergeConflict");
		await resolveWithOwnSide();

		expect(git(fr.firstPath, "rev-list --parents -n1 HEAD").split(" ")).toHaveLength(3);
		expect(git(fr.firstPath, "ls-tree -r --name-only HEAD").split("\n")).not.toContain(JUNK);
		expect(porcelain()).toContain(`?? ${JUNK}`);
	});
});
