import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type CommandTree, createCommands } from "@app/commands";
import getApp from "@app/node/app";
import TestContext from "@app/test/TestContext";
import type { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import JSZip from "jszip";

const md = (title: string, body = "") => `---\ntitle: ${title}\n---\n\n${body}\n`;

const FILES: Record<string, string> = {
	"docs/.doc-root.yaml": "title: Docs\n",
	"docs/empty/_index.md": md("Empty section"),
	"docs/empty/child.md": md("Child", "Body text"),
	"docs/written/_index.md": md("Written section", "Section text"),
	"docs/written/child.md": md("Other child", "Other text"),
};

let root: string;
let commands: CommandTree;

const sectionContent = async (itemPath: string, hideChildLinks: boolean) => {
	const command = commands.item.getPrintableContent;
	const query = { catalogName: "docs", itemPath, isCategory: "true", hideChildLinks: String(hideChildLinks) };
	const { items } = await command.do(command.params(new TestContext(), query, undefined));
	return (items[0].content as Tag).children;
};

const wordTexts = async (itemPath: string, hideChildLinks: boolean, titleNumber = false) => {
	const command = commands.word.getAsWordDocument;
	const query = {
		catalogName: "docs",
		itemPath,
		isCategory: "true",
		hideChildLinks: String(hideChildLinks),
		titleNumber: String(titleNumber),
	};
	const buffer = await command.do(command.params(new TestContext(), query, undefined));
	const document = await (await JSZip.loadAsync(buffer)).file("word/document.xml").async("string");
	return [...document.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]);
};

describe("Export options", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-export-child-links-"));
		for (const [path, content] of Object.entries(FILES)) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		delete global.app;
		delete global.commands;
		delete global.config;
		process.env.ROOT_PATH = root;
		commands = createCommands(await getApp());
	});

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
	});

	describe("pdf", () => {
		test("a section without text shows its child list by default", async () => {
			expect(await sectionContent("docs/empty/_index.md", false)).not.toHaveLength(0);
		});

		test("the option leaves a section without text empty", async () => {
			expect(await sectionContent("docs/empty/_index.md", true)).toHaveLength(0);
		});

		test("the option keeps the text of a section that has it", async () => {
			expect(await sectionContent("docs/written/_index.md", true)).not.toHaveLength(0);
		});
	});

	describe("docx numbering", () => {
		test("an exported section is numbered and its articles continue its number", async () => {
			expect(await wordTexts("docs/written/_index.md", false, true)).toEqual(
				expect.arrayContaining(["1. Written section", "1.1. Other child"]),
			);
		});

		test("a catalog has no number, its sections start from one", async () => {
			expect(await wordTexts("", false, true)).toEqual(
				expect.arrayContaining(["1. Empty section", "1.1. Child", "2. Written section"]),
			);
		});
	});

	describe("docx", () => {
		test("a section without text lists its children by default", async () => {
			const texts = await wordTexts("docs/empty/_index.md", false);
			expect(texts.filter((text) => text === "Child")).toHaveLength(2);
		});

		test("the option leaves only the child's own title", async () => {
			expect(await wordTexts("docs/empty/_index.md", true)).toEqual(["Empty section", "Child", "Body text"]);
		});
	});
});
