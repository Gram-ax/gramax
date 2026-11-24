/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import Path from "@core/FileProvider/Path/Path";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import type WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";

const ARTICLE = "article.md";
const MOVED = "moved.md";
const data = FileRepository.sourceData;

const git = (cwd: string, command: string) => execSync(`git ${command}`, { cwd, stdio: "pipe" }).toString().trim();

const commit = (cwd: string, message: string) => {
	git(cwd, "add -A");
	git(cwd, `commit -m "${message}"`);
};

const article = (body: string) => `---\ntitle: T\n---\n\n${body}\n`;

let fr: FileRepository;
let mine: WorkdirRepository;
let minePath: string;
let theirsPath: string;

const seed = (content: string) => {
	fs.writeFileSync(`${minePath}/${ARTICLE}`, content);
	commit(minePath, "seed");
	git(minePath, "push");
	git(theirsPath, "pull");
};

describe("an article the other side moved while I was editing it", () => {
	beforeEach(() => {
		fr = new FileRepository(__dirname);
		({ firstInstance: mine } = fr.create());
		minePath = fr.firstPath;
		theirsPath = fr.secondPath;
	});

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		fr.clear();
		fr = null;
	});

	test("a sync carries my unpublished edit to the new path", async () => {
		seed(article("First\n\nSecond"));

		git(theirsPath, `mv ${ARTICLE} ${MOVED}`);
		commit(theirsPath, "move");
		git(theirsPath, "push");

		fs.writeFileSync(`${minePath}/${ARTICLE}`, article("First, mine\n\nSecond"));

		const result = await mine.sync({ data });

		expect(result.conflicts.files).toEqual([]);
		expect(fs.existsSync(`${minePath}/${ARTICLE}`)).toBe(false);
		expect(fs.readFileSync(`${minePath}/${MOVED}`, "utf-8")).toContain("First, mine");
	});

	test("the sync remembers where the article I was changing went", async () => {
		seed(article("First\n\nSecond"));

		git(theirsPath, `mv ${ARTICLE} ${MOVED}`);
		commit(theirsPath, "move");
		git(theirsPath, "push");

		fs.writeFileSync(`${minePath}/${ARTICLE}`, article("First, mine\n\nSecond"));

		await mine.sync({ data });

		expect((await mine.conflictManifest.read()).moves).toEqual({
			[MOVED]: { oldPath: ARTICLE, path: MOVED },
		});
	});

	test("an article that moves while I am changing nothing passes without a word", async () => {
		seed(article("First"));

		git(theirsPath, `mv ${ARTICLE} ${MOVED}`);
		commit(theirsPath, "move");
		git(theirsPath, "push");

		await mine.sync({ data });

		expect((await mine.conflictManifest.read()).moves).toEqual({});
	});

	test("publishing my change closes the episode the sync opened", async () => {
		seed(article("First"));

		git(theirsPath, `mv ${ARTICLE} ${MOVED}`);
		commit(theirsPath, "move");
		git(theirsPath, "push");

		fs.writeFileSync(`${minePath}/${ARTICLE}`, article("First, mine"));
		await mine.sync({ data });
		expect(Object.keys((await mine.conflictManifest.read()).moves)).toEqual([MOVED]);

		await mine.publish({ commitMessage: "mine", data, filesToPublish: [new Path(MOVED)] });

		expect((await mine.conflictManifest.read()).moves).toEqual({});
	});
});
