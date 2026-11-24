/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import materializeMine from "@ext/git/core/GitConflict/logic/materializeMine";
import mergeArticle from "@ext/git/core/GitConflict/logic/mergeArticle";
import readConflictSides, { readFrozenSide } from "@ext/git/core/GitConflict/logic/readConflictSides";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import type WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { JSONContent } from "@tiptap/core";

const ARTICLE = "article.md";
const schema = getSchema();
const sourceData = FileRepository.sourceData;

const article = (first: string, third: string) => `${first}\n\nSecond\n\n${third}\n`;

const git = (cwd: string, command: string) => execSync(`git ${command}`, { cwd, stdio: "pipe" }).toString().trim();

const commitArticle = (cwd: string, content: string, message: string) => {
	fs.writeFileSync(`${cwd}/${ARTICLE}`, content);
	git(cwd, "add .");
	git(cwd, `commit -m "${message}"`);
};

const parseParagraphs = async (markdown: string): Promise<JSONContent> => ({
	content: markdown
		.split(/\n{2,}/)
		.map((block) => block.trim())
		.filter(Boolean)
		.map((text) => DocCreator.p(text)),
	type: "doc",
});

const texts = (content: JSONContent[] | undefined) =>
	(content ?? []).map((node) => node.content?.map((child) => child.text).join("") ?? "");

let fr: FileRepository;
let mine: WorkdirRepository;
let minePath: string;
let theirsPath: string;
let manifest: ConflictManifestProvider;

const blobPath = (oid: string) => `${minePath}/.git/gramax/blobs/${oid}`;

const conflictingPull = async () => {
	commitArticle(minePath, article("First", "Third"), "seed");
	git(minePath, "push");
	git(theirsPath, "pull");

	commitArticle(theirsPath, article("First, incoming", "Third"), "incoming");
	git(theirsPath, "push");

	commitArticle(minePath, article("First, mine", "Third, mine"), "mine");
	git(minePath, "fetch");

	const results = await mine.gvc.mergeBranch(sourceData, { theirs: "origin/master" });
	return results.find((result) => result.path === ARTICLE);
};

const recordOf = (result: Awaited<ReturnType<typeof conflictingPull>>): ArticleConflictRecord => ({
	base: result.base ?? null,
	incoming: result.incoming ?? null,
	incomingCommit: result.incomingCommit,
	mineFallback: result.mineFallback ?? null,
	operationId: `${result.incomingCommit.oid}:${result.path}`,
	properties: [],
	path: result.path,
	unresolvedCount: 1,
});

describe("the three versions of a conflicted article", () => {
	beforeEach(() => {
		fr = new FileRepository(__dirname);
		({ firstInstance: mine } = fr.create());
		minePath = fr.firstPath;
		theirsPath = fr.secondPath;
		manifest = new ConflictManifestProvider(new Path("FILE_WORKDIR1"), new DiskFileProvider(new Path(__dirname)));
	});

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		fr.clear();
		fr = null;
		jest.restoreAllMocks();
	});

	test("a conflicting pull freezes the base, my side and the incoming one", async () => {
		const result = await conflictingPull();

		expect(result.base).toBeTruthy();
		expect(result.mineFallback).toBeTruthy();
		expect(result.incoming).toBeTruthy();
		for (const side of [result.base, result.mineFallback, result.incoming]) {
			expect(fs.existsSync(blobPath(side.oid))).toBe(true);
		}
		expect(fs.readFileSync(blobPath(result.base.oid), "utf-8")).toBe(article("First", "Third"));
	});

	test("the merge disputes the block both sides rewrote and keeps the one only I touched", async () => {
		const result = await conflictingPull();
		const workingCopy = fs.readFileSync(`${minePath}/${ARTICLE}`, "utf-8");

		const sides = await readConflictSides(recordOf(result), manifest);
		const mine = await materializeMine(
			workingCopy,
			await readFrozenSide(result.mineFallback, manifest),
			parseParagraphs,
		);
		expect(mine.source).toBe("snapshot");

		const merged = await mergeArticle(
			sides,
			mine,
			{ props: {}, source: "working-copy" },
			parseParagraphs,
			schema,
			() => true,
		);

		expect(merged.conflicts).toHaveLength(1);
		expect(texts(merged.conflicts[0].mine)).toEqual(["First, mine"]);
		expect(texts(merged.conflicts[0].incoming)).toEqual(["First, incoming"]);
		expect(texts(merged.doc.content)).toEqual(["First", "Second", "Third, mine"]);
	});

	test("a second conflicting pull leaves the first round's base untouched", async () => {
		const first = await conflictingPull();
		await manifest.saveConflict(recordOf(first));
		const frozenBase = fs.readFileSync(blobPath(first.base.oid), "utf-8");

		await mine.gvc.add([new Path(ARTICLE)]);
		await mine.gvc.commit("keep the markers", sourceData);
		commitArticle(theirsPath, article("First, incoming again", "Third"), "incoming again");
		git(theirsPath, "push");
		git(minePath, "fetch");

		const second = (await mine.gvc.mergeBranch(sourceData, { theirs: "origin/master" })).find(
			(result) => result.path === ARTICLE,
		);
		await manifest.saveConflict(recordOf(second));

		const kept = (await manifest.read()).files[ARTICLE].base;
		expect(kept.oid).toBe(first.base.oid);
		expect(fs.readFileSync(blobPath(kept.oid), "utf-8")).toBe(frozenBase);
	});
});
