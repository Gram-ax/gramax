/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import { getConfig } from "@app/config/AppConfig";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import fs from "fs";
import * as yaml from "js-yaml";
import { resolve } from "path";

const ROOT = resolve(__dirname, "tests-comments-follow");
const REMOTES = resolve(__dirname, "tests-comments-follow-remotes");

/** Long enough that git's rename detection pairs it only with a copy of itself. */
const BODY = `${Array.from({ length: 20 }, (_, i) => `Строка ${i} исходного текста статьи.`).join("\n")}\n`;
const REWRITTEN = `${Array.from({ length: 20 }, (_, i) => `Новая строка ${i}, ничего общего.`).join("\n")}\n`;
const page = (title: string, body = BODY) => `---\ntitle: ${title}\n---\n\n${body}`;
const ARTICLE = page("Статья");
/** A folder is a section only with its own `_index.md`; without one its articles take the parent's paths. */
const SECTION_INDEX = "---\ntitle: Раздел\n---\n";
const COMMENTED_LINE = "Строка 10 исходного текста статьи.";
const ANCHOR = `<comment id="mine">`;

const DOC_ROOT = "syntax: XML\n";
const TRANSLATED_DOC_ROOT = `${DOC_ROOT}language: ru\nsupportedLanguages:\n  - ru\n  - en\n`;

type Layout = {
	what: string;
	slug: string;
	docRoot?: string;
	files: Record<string, string>;
	moves: [from: string, to: string][];
	article: { before: string; after: string };
};

const LAYOUTS: Layout[] = [
	{
		what: "an article",
		slug: "article",
		files: { "article.md": ARTICLE },
		moves: [["article.md", "moved/article.md"]],
		article: { before: "article.md", after: "moved/article.md" },
	},
	{
		what: "a section",
		slug: "section",
		files: { "sec/_index.md": page("Раздел") },
		moves: [["sec", "moved"]],
		article: { before: "sec/_index.md", after: "moved/_index.md" },
	},
	{
		what: "an article inside a moved section",
		slug: "section-child",
		files: { "sec/_index.md": SECTION_INDEX, "sec/article.md": ARTICLE },
		moves: [["sec", "moved"]],
		article: { before: "sec/article.md", after: "moved/article.md" },
	},
	{
		what: "an article in a folder without _index.md",
		slug: "plain-folder",
		files: { "plain/article.md": ARTICLE },
		moves: [["plain/article.md", "moved/article.md"]],
		article: { before: "plain/article.md", after: "moved/article.md" },
	},
	{
		what: "a translation",
		slug: "translation",
		docRoot: TRANSLATED_DOC_ROOT,
		files: { "article.md": ARTICLE, "en/_index.md": SECTION_INDEX, "en/article.md": page("Article") },
		moves: [
			["article.md", "moved/article.md"],
			["en/article.md", "en/moved/article.md"],
		],
		article: { before: "en/article.md", after: "en/moved/article.md" },
	},
];
const OTHERS = ["alias-elsewhere", "merge", "no-move"];

let app: Application;

const git = (cwd: string, args: string) => execSync(`git ${args}`, { cwd, stdio: "pipe" });
const mine = (slug: string) => `${ROOT}/${slug}`;
const teammate = (slug: string) => `${REMOTES}/${slug}-teammate`;
const commentsAt = (slug: string, articlePath: string) =>
	`${mine(slug)}/${articlePath.replace(/\.md$/, "")}.comments.yaml`;

const write = (dir: string, path: string, content: string) => {
	fs.mkdirSync(resolve(dir, path, ".."), { recursive: true });
	fs.writeFileSync(`${dir}/${path}`, content);
};

const move = (dir: string, from: string, to: string) => {
	fs.mkdirSync(resolve(dir, to, ".."), { recursive: true });
	git(dir, `mv ${from} ${to}`);
};

const commentsFile = (id: string) =>
	yaml.dump({
		[id]: {
			comment: { dateTime: "2026-09-23T15:06:33.892Z", user: { mail: "a@test.com", name: "A" }, content: id },
			answers: [],
		},
	});

const readIds = (path: string) => Object.keys(yaml.load(fs.readFileSync(path, "utf-8")) as object).sort();

/** What a move in Gramax leaves in the article: its previous path, recorded in the frontmatter. */
const withAlias = (from: string, body: string) =>
	`---\ntitle: Статья\naliases:\n  - path: ${from}\n    moved: "2026-09-23T14:09:29Z"\n---\n\n${body}`;

const cloneAs = (remote: string, dir: string, name: string) => {
	execSync(`git clone "${remote}" "${dir}"`, { stdio: "pipe" });
	git(dir, `config user.name "${name}"`);
	git(dir, `config user.email ${name.toLowerCase()}@test.com`);
};

/** A catalog with `files` published and pulled by a teammate. */
const createCatalog = (slug: string, files: Record<string, string>, docRoot = DOC_ROOT) => {
	const remote = `${REMOTES}/${slug}.git`;
	execSync(`git init -b master --bare "${remote}"`, { stdio: "pipe" });
	cloneAs(remote, mine(slug), "Me");
	for (const [path, content] of Object.entries({ ".doc-root.yaml": docRoot, ...files }))
		write(mine(slug), path, content);
	git(mine(slug), "add .");
	git(mine(slug), `commit -m "catalog"`);
	git(mine(slug), "push -u origin master");
	cloneAs(remote, teammate(slug), "Teammate");
};

const teammatePublishes = (slug: string, change: (dir: string) => void) => {
	change(teammate(slug));
	git(teammate(slug), "add -A");
	git(teammate(slug), `commit -m "teammate"`);
	git(teammate(slug), "push");
};

/** What commenting leaves before a sync: an anchor in the article, a new comments file, both staged. */
const commentLocally = (slug: string, articlePath: string) => {
	const path = `${mine(slug)}/${articlePath}`;
	fs.writeFileSync(
		path,
		fs.readFileSync(path, "utf-8").replace(COMMENTED_LINE, `${ANCHOR}${COMMENTED_LINE}</comment>`),
	);
	fs.writeFileSync(commentsAt(slug, articlePath), commentsFile("mine"));
	git(mine(slug), "add -A");
};

const sync = async (slug: string) => {
	const catalog: Catalog = await app.wm.current().getContextlessCatalog(slug);
	await catalog.repo.sync({ data: FileRepository.sourceData });
};

const expectCommentsWithAnchor = (slug: string, articlePath: string, ids: string[]) => {
	expect(fs.readFileSync(`${mine(slug)}/${articlePath}`, "utf-8")).toContain(ANCHOR);
	expect(readIds(commentsAt(slug, articlePath))).toEqual(ids);
};

describe("comments left before a sync go where git carried their anchors", () => {
	beforeAll(async () => {
		jest.spyOn(GitStorage.prototype, "validateStorageName").mockImplementation(() => Promise.resolve());
		fs.mkdirSync(ROOT, { recursive: true });
		fs.mkdirSync(REMOTES, { recursive: true });
		for (const { slug, files, docRoot } of LAYOUTS) createCatalog(slug, files, docRoot);
		for (const slug of OTHERS) createCatalog(slug, { "article.md": ARTICLE });

		process.env.ROOT_PATH = ROOT;
		app = await getApp({ ...getConfig(), isReadOnly: false });
	});

	afterAll(async () => {
		await RepositoryProvider.resetRepo();
		fs.rmSync(ROOT, { recursive: true, force: true });
		fs.rmSync(REMOTES, { recursive: true, force: true });
		delete global.app;
		jest.restoreAllMocks();
	});

	test.each(LAYOUTS)("on $what", async ({ slug, moves, article }) => {
		teammatePublishes(slug, (dir) => moves.forEach(([from, to]) => move(dir, from, to)));
		commentLocally(slug, article.before);

		await sync(slug);

		expectCommentsWithAnchor(slug, article.after, ["mine"]);
		expect(fs.existsSync(commentsAt(slug, article.before))).toBe(false);
	});

	test("even when an alias points elsewhere", async () => {
		// the alias names where the article went, yet git pairs the deleted article with its verbatim copy
		teammatePublishes("alias-elsewhere", (dir) => {
			move(dir, "article.md", "moved/article.md");
			write(dir, "moved/_index.md", SECTION_INDEX);
			write(dir, "moved/article.md", withAlias("article", REWRITTEN));
			write(dir, "copy/_index.md", SECTION_INDEX);
			write(dir, "copy/article.md", ARTICLE);
		});
		commentLocally("alias-elsewhere", "article.md");

		await sync("alias-elsewhere");

		expectCommentsWithAnchor("alias-elsewhere", "copy/article.md", ["mine"]);
		expect(fs.existsSync(commentsAt("alias-elsewhere", "moved/article.md"))).toBe(false);
		expect(fs.existsSync(commentsAt("alias-elsewhere", "article.md"))).toBe(false);
	});

	test("joining the comments already at the new place", async () => {
		teammatePublishes("merge", (dir) => {
			move(dir, "article.md", "moved/article.md");
			write(dir, "moved/article.comments.yaml", commentsFile("theirs"));
		});
		commentLocally("merge", "article.md");

		await sync("merge");

		expectCommentsWithAnchor("merge", "moved/article.md", ["mine", "theirs"]);
		expect(fs.existsSync(commentsAt("merge", "article.md"))).toBe(false);
	});

	test("nowhere when the sync moves nothing", async () => {
		teammatePublishes("no-move", (dir) => write(dir, "other.md", page("Другая")));
		commentLocally("no-move", "article.md");

		await sync("no-move");

		expectCommentsWithAnchor("no-move", "article.md", ["mine"]);
	});
});
