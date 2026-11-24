/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import type WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import fs from "fs";

const data = FileRepository.sourceData;

let fr: FileRepository;
let rep: WorkdirRepository;

const git = (cwd: string, args: string) => execSync(`git ${args}`, { cwd, stdio: "pipe" }).toString().trim();

/** A commit on the remote that the first working copy has not pulled yet; returns its oid. */
const pushIncoming = (): string => {
	fs.writeFileSync(`${fr.secondPath}/incoming`, "incoming");
	git(fr.secondPath, "add .");
	git(fr.secondPath, `-c user.name=Other -c user.email=other@test.com commit -m incoming`);
	git(fr.secondPath, "push");
	return git(fr.barePath, "rev-parse master");
};

describe("two syncs of one repository", () => {
	beforeEach(() => {
		fr = new FileRepository(__dirname);
		({ firstInstance: rep } = fr.create());
	});

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		fr.clear();
		fr = null;
		jest.restoreAllMocks();
	});

	/**
	 * On web the page syncs by itself after load, and the user can press Sync at the same time. When the second
	 * pull fails after the first one has moved HEAD, the pull looks half-done, and the reset meant to undo that
	 * takes the branch back to where the second sync found it.
	 */
	test("a sync that starts while another is pulling waits for it and keeps the pulled commit", async () => {
		const incoming = pushIncoming();

		const realPull = GitStorage.prototype.pull;
		let firstSync: Promise<unknown>;
		let firstPull: Promise<GitMergeResult[]> | undefined;
		let firstPullDone = false;
		let secondPullArrived: () => void;
		const secondPullArrives = new Promise<void>((resolve) => {
			secondPullArrived = resolve;
		});
		let pullsOverlapped = false;

		// The first pull holds on until the second one arrives, or 300 ms if it never does. The second one fails
		// only once the first sync is through, so it reads the HEAD that sync left.
		jest.spyOn(GitStorage.prototype, "pull").mockImplementation(async function (this: GitStorage, source) {
			if (!firstPull) {
				firstPull = (async () => {
					await Promise.race([secondPullArrives, new Promise((resolve) => setTimeout(resolve, 300))]);
					const conflicts = await realPull.call(this, source);
					firstPullDone = true;
					return conflicts;
				})();
				return firstPull;
			}
			pullsOverlapped = !firstPullDone;
			secondPullArrived();
			await firstSync.catch(() => undefined);
			throw new Error("lock file timed out");
		});

		firstSync = rep.sync({ data });
		await Promise.allSettled([firstSync, rep.sync({ data })]);

		expect(git(fr.firstPath, "rev-parse HEAD")).toBe(incoming);
		expect(git(fr.firstPath, "status --porcelain")).toBe("");
		expect(pullsOverlapped).toBe(false);
	});
});
