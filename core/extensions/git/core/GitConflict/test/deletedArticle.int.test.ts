/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import isIncomingDeletion from "@ext/git/core/GitConflict/logic/incomingDeletion";
import partitionArticleConflicts from "@ext/git/core/GitConflict/logic/partitionArticleConflicts";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import type WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";

const ARTICLE = "article.md";
const MOVED = "moved.md";
const sourceData = FileRepository.sourceData;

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

const catalog = {
	customProviders: {},
	findItemByItemPath: () => ({ type: ItemType.article }),
	getItemRefPath: (path: { value: string }) => path,
} as never;

const parser = {
	editParse: async () => ({ content: [], type: "doc" }),
} as unknown as MarkdownParser;

describe("an article one side edited and the other removed or moved", () => {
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

	test("a deletion arrives with both my sides frozen and no incoming one", async () => {
		seed(article("First"));

		fs.unlinkSync(`${theirsPath}/${ARTICLE}`);
		commit(theirsPath, "delete");
		git(theirsPath, "push");

		fs.writeFileSync(`${minePath}/${ARTICLE}`, article("First, mine"));
		commit(minePath, "mine");
		git(minePath, "fetch");

		const [conflict] = await mine.gvc.mergeBranch(sourceData, { theirs: "origin/master" });

		expect(isIncomingDeletion(conflict)).toBe(true);
		// The file git leaves behind is mine, whole and unmarked — which is why nothing in it can say
		// the decision is open.
		expect(fs.readFileSync(`${minePath}/${ARTICLE}`, "utf-8")).toBe(article("First, mine"));
	});

	test("the deletion is decided in the article, not in the merge editor", async () => {
		seed(article("First"));

		fs.unlinkSync(`${theirsPath}/${ARTICLE}`);
		commit(theirsPath, "delete");
		git(theirsPath, "push");

		fs.writeFileSync(`${minePath}/${ARTICLE}`, article("First, mine"));
		commit(minePath, "mine");
		git(minePath, "fetch");

		const conflicts = await mine.gvc.mergeBranch(sourceData, { theirs: "origin/master" });
		const files = conflicts.map((conflict) => ({
			...conflict,
			content: fs.readFileSync(`${minePath}/${conflict.path}`, "utf-8"),
		}));

		const { inline, fallback } = await partitionArticleConflicts(files, catalog, (_article, markdown) =>
			parser.editParse(markdown),
		);

		expect(fallback).toEqual([]);
		expect(inline).toHaveLength(1);
		expect(inline[0].unresolvedCount).toBe(1);
	});

	// The spec: a moved article resolves itself, the edits follow it, and only content stays a question.
	test("a move applies itself and carries my edits to the new path", async () => {
		seed(article("First\n\nSecond"));

		git(theirsPath, `mv ${ARTICLE} ${MOVED}`);
		commit(theirsPath, "move");
		git(theirsPath, "push");

		fs.writeFileSync(`${minePath}/${ARTICLE}`, article("First, mine\n\nSecond"));
		commit(minePath, "mine");
		git(minePath, "fetch");

		const conflicts = await mine.gvc.mergeBranch(sourceData, { theirs: "origin/master" });

		expect(conflicts).toEqual([]);
		expect(fs.existsSync(`${minePath}/${ARTICLE}`)).toBe(false);
		expect(fs.readFileSync(`${minePath}/${MOVED}`, "utf-8")).toContain("First, mine");
	});
});
