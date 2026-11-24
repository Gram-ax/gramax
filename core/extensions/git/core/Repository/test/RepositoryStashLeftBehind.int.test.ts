/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import ApplicationCache from "@app/cache/ApplicationCache";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import fs from "fs";
import nodePath from "path";

const data = FileRepository.sourceData;

const SCENARIO = "scenario.md";
const NOTES = "notes.md";
const NEW_ARTICLE = "new-article.md";

let fr: FileRepository;
let rep: WorkdirRepository;

const git = (cwd: string, args: string) => execSync(`git ${args}`, { cwd, stdio: "pipe" }).toString().trim();

const writeIn = (root: string, path: string, content: string) => {
	fs.mkdirSync(nodePath.dirname(`${root}/${path}`), { recursive: true });
	fs.writeFileSync(`${root}/${path}`, content);
};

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

describe("a stash left behind that no longer applies cleanly", () => {
	beforeEach(async () => {
		fr = new FileRepository(__dirname);
		({ firstInstance: rep } = fr.create());
		pushFromOther((root) => {
			writeIn(root, SCENARIO, "base\n");
			writeIn(root, NOTES, "base\n");
		});
		git(fr.firstPath, "pull -q");

		writeIn(fr.firstPath, NOTES, "an edit from an earlier interrupted sync\n");
		await rep.stash();
		writeIn(fr.firstPath, SCENARIO, "an edit from an interrupted sync\n");
		await rep.stash();

		pushFromOther((root) => writeIn(root, SCENARIO, "what arrived since\n"));
		git(fr.firstPath, "pull -q");
	});

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		fr.clear();
		fr = null;
	});

	test("leaves the user's current work on disk when the catalog is opened", async () => {
		writeIn(fr.firstPath, NEW_ARTICLE, "an article written since\n");

		const reopened = await reopen();

		expect(readIn(NEW_ARTICLE)).toBe("an article written since\n");
		expect(readIn(SCENARIO)).toBe("what arrived since\n");
		expect(readIn(NOTES)).toBe("base\n");
		expect((await reopened.getState()).inner.value).toBe("default");
		expect(gramaxStashes()).toHaveLength(2);
	});

	test("raises its conflict once nothing of the user's would be put aside for it", async () => {
		const reopened = await reopen();

		expect((await reopened.getState()).inner.value).toBe("stashConflict");
		expect(readIn(SCENARIO)).toContain("<<<<<<<");
	});

	test("takes every stash the replay put back out of refs/stash once its conflict is resolved", async () => {
		const reopened = await reopen();

		await (await reopened.getState()).resolveMerge([{ path: SCENARIO, content: "settled\n" }], data);

		expect(readIn(NOTES)).toBe("an edit from an earlier interrupted sync\n");
		expect(readIn(SCENARIO)).toBe("settled\n");
		expect(gramaxStashes()).toHaveLength(0);
	});
});
