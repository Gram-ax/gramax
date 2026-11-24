/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import articleBody from "@core/FileStructue/articleBody";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import type WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import fs from "fs";
import matter from "gray-matter";
import nodePath from "path";

const data = FileRepository.sourceData;

const FROM = "space/ai-open-source/_index.md";
const TO = "space/ai/_index.md";

const PROPERTIES = "---\norder: 13\ntitle: AI\n";
const ALIASES = 'aliases:\n  - path: space/ai-open-source\n    moved: "2026-10-21T13:39:41Z"\n';
const LOOSE_LIST = "-  **Write** from scratch.\n\n-  **Transcribe** a call.\n";
const TIGHT_LIST = "- **Write** from scratch.\n- **Transcribe** a call.\n";
const article = (aliases: string, list: string) =>
	`${PROPERTIES}${aliases}---\n\nIntro\n\n${list}\n## Setup\n\nNothing to deploy.\n`;

let fr: FileRepository;
let rep: WorkdirRepository;

const git = (cwd: string, args: string) => execSync(`git ${args}`, { cwd, stdio: "pipe" }).toString().trim();

const writeIn = (root: string, path: string, content: string) => {
	fs.mkdirSync(nodePath.dirname(`${root}/${path}`), { recursive: true });
	fs.writeFileSync(`${root}/${path}`, content);
};

const moveIn = (root: string, content: string) => {
	fs.rmSync(`${root}/${FROM}`);
	writeIn(root, TO, content);
};

const pushFromOther = (change: (root: string) => void) => {
	git(fr.secondPath, "pull -q --no-rebase");
	change(fr.secondPath);
	git(fr.secondPath, "add -A");
	git(fr.secondPath, "-c user.name=Other -c user.email=other@test.com commit -qm other");
	git(fr.secondPath, "push -q");
};

describe("an article both sides moved to the same place", () => {
	beforeEach(() => {
		fr = new FileRepository(__dirname);
		({ firstInstance: rep } = fr.create());
		pushFromOther((root) => writeIn(root, FROM, article("", LOOSE_LIST)));
		git(fr.firstPath, "pull -q");
	});

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		fr.clear();
		fr = null;
	});

	test("keeps its properties outside the conflict the sync leaves in it", async () => {
		pushFromOther((root) => moveIn(root, article(ALIASES, LOOSE_LIST)));
		moveIn(fr.firstPath, article(ALIASES, TIGHT_LIST));

		await rep.sync({ data });

		const content = fs.readFileSync(`${fr.firstPath}/${TO}`, "utf-8");
		expect(content.startsWith(PROPERTIES)).toBe(true);
		expect(matter(content).data).toMatchObject({
			order: 13,
			title: "AI",
			aliases: [{ path: "space/ai-open-source" }],
		});
		expect(articleBody(content)).not.toContain("order: 13");
		expect(articleBody(content)).toContain("Intro");
	});
});
