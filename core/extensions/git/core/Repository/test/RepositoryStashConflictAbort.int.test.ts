/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import type WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import fs from "fs";

const data = FileRepository.sourceData;

const MINE = "mine, never published";

let fr: FileRepository;
let rep: WorkdirRepository;

const git = (cwd: string, args: string) => execSync(`git ${args}`, { cwd, stdio: "pipe" }).toString().trim();
const editedFile = () => `${fr.firstPath}/init`;

const pushIncomingEditOfTheSameLine = () => {
	fs.writeFileSync(`${fr.secondPath}/init`, "incoming");
	git(fr.secondPath, "add .");
	git(fr.secondPath, "-c user.name=Other -c user.email=other@test.com commit -m incoming");
	git(fr.secondPath, "push");
};

const syncIntoConflictAndAbort = async () => {
	const { conflicts } = await rep.sync({ data });
	expect(conflicts.files.length).toBeGreaterThan(0);
	await (await rep.getState()).abortMerge(data);
};

describe("aborting a stash conflict raised by a sync", () => {
	beforeEach(() => {
		fr = new FileRepository(__dirname);
		({ firstInstance: rep } = fr.create());
	});

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		fr.clear();
		fr = null;
	});

	test("the second abort in a row also puts back the commit and the local edit", async () => {
		const headBefore = git(fr.firstPath, "rev-parse HEAD");
		pushIncomingEditOfTheSameLine();
		fs.writeFileSync(editedFile(), MINE);

		await syncIntoConflictAndAbort();
		expect(git(fr.firstPath, "rev-parse HEAD")).toBe(headBefore);
		expect(fs.readFileSync(editedFile(), "utf-8")).toBe(MINE);

		await syncIntoConflictAndAbort();
		expect(git(fr.firstPath, "rev-parse HEAD")).toBe(headBefore);
		expect(fs.readFileSync(editedFile(), "utf-8")).toBe(MINE);
	});
});
