/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import type WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import fs from "fs";

const data = FileRepository.sourceData;

const SCENARIO = "scenario.md";
const NOTES = "notes.md";

let fr: FileRepository;
let rep: WorkdirRepository;

const git = (cwd: string, args: string) => execSync(`git ${args}`, { cwd, stdio: "pipe" }).toString().trim();

const writeIn = (root: string, path: string, content: string) => fs.writeFileSync(`${root}/${path}`, content);

const readIn = (path: string) => fs.readFileSync(`${fr.firstPath}/${path}`, "utf-8");

const pushFromOther = (change: (root: string) => void) => {
	git(fr.secondPath, "pull -q --no-rebase");
	change(fr.secondPath);
	git(fr.secondPath, "add -A");
	git(fr.secondPath, "-c user.name=Other -c user.email=other@test.com commit -qm other");
	git(fr.secondPath, "push -q");
};

const gramaxStashes = () =>
	git(fr.firstPath, "stash list --format=%s")
		.split("\n")
		.filter((line) => line.endsWith("gx-stash"));

describe("a sync conflict the user settles outside the resolver", () => {
	beforeEach(async () => {
		fr = new FileRepository(__dirname);
		({ firstInstance: rep } = fr.create());
		pushFromOther((root) => {
			writeIn(root, SCENARIO, "base\n");
			writeIn(root, NOTES, "base\n");
		});
		git(fr.firstPath, "pull -q");

		writeIn(fr.firstPath, SCENARIO, "mine\n");
		writeIn(fr.firstPath, NOTES, "mine\n");
		pushFromOther((root) => {
			writeIn(root, SCENARIO, "theirs\n");
			writeIn(root, NOTES, "theirs\n");
		});
		await rep.sync({ data });
		expect((await rep.getState()).inner.value).toBe("stashConflict");
	});

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		fr.clear();
		fr = null;
	});

	test("leaves no stash to replay and no conflict in the index once every file is settled", async () => {
		writeIn(fr.firstPath, SCENARIO, "settled\n");
		writeIn(fr.firstPath, NOTES, "settled too\n");

		expect(await (await rep.getState()).isMergeStateValid()).toBe(false);

		expect(gramaxStashes()).toHaveLength(0);
		expect(git(fr.firstPath, "status --porcelain").split("\n").sort()).toEqual([`M  ${NOTES}`, `M  ${SCENARIO}`]);
		expect(readIn(SCENARIO)).toBe("settled\n");
	});

	test("stages only the settled file and leaves the other one's markers to the article", async () => {
		writeIn(fr.firstPath, SCENARIO, "settled\n");

		expect(await (await rep.getState()).isMergeStateValid()).toBe(false);

		expect(gramaxStashes()).toHaveLength(0);
		expect(git(fr.firstPath, `status --porcelain ${SCENARIO}`)).toBe(`M  ${SCENARIO}`);
		expect(git(fr.firstPath, `status --porcelain ${NOTES}`)).toBe(`UU ${NOTES}`);
	});
});
