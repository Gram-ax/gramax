import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getApp from "@app/node/app";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import { findFileReferrers } from "@core/Resource/fileReferrers";
import { FILE_ATTRS } from "@ext/markdown/elements/onDocChange/resourceDeletions";
import OPEN_API_NAME from "@ext/markdown/elements/openApi/name";

const md = (title: string, body: string) => `---\ntitle: ${title}\n---\n\n${body}\n`;

/** Each node of `FILE_ATTRS`, as an article of another folder writes it. */
const NODES: Record<string, [string, string]> = {
	image: ["![](../files/pic.png)", "pic.png"],
	inlineImage: ["Text ![](../files/inline.png) text", "inline.png"],
	drawio: ["[drawio:../files/scheme.svg]", "scheme.svg"],
	diagrams: ['<mermaid path="../files/tagged.mermaid" />', "tagged.mermaid"],
	mermaid: ["[mermaid:../files/flow.mermaid]", "flow.mermaid"],
	"plant-uml": ["[plant-uml:../files/seq.puml]", "seq.puml"],
	bpmn: ['<bpmn path="../files/process.bpmn" />', "process.bpmn"],
	[OPEN_API_NAME]: ["[openapi:../files/spec.yaml]", "spec.yaml"],
	video: ['<video path="https://example.com/clip.mp4" cover="../files/shot.png" />', "shot.png"],
};

const ELEMENTS: [string, string, string][] = [
	...Object.entries(NODES).map(([node, [body, file]]): [string, string, string] => [`a ${node}`, body, file]),
	// No node names these: an attachment is a mark, a part of a spec is reached by `$ref`.
	["an attached file", "[The form](../files/form.pdf)", "form.pdf"],
	["a file a spec refers to", "[openapi:../files/spec.yaml]", "common.yaml"],
];

let root: string;
let app: Application;

describe("A file used by an element of another article", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-file-referrers-"));
		const files: Record<string, string> = {
			"docs/.doc-root.yaml": "title: Docs\n",
			"docs/files/spec.yaml":
				"openapi: 3.0.0\ncomponents:\n  schemas:\n    Pet:\n      $ref: './common.yaml#/Pet'\n",
			"docs/files/common.yaml": "Pet:\n  type: object\n",
		};
		ELEMENTS.forEach(([, body, file], index) => {
			files[`docs/use/a${index}.md`] = md(`A${index}`, body);
			files[`docs/files/${file}`] ??= "bytes";
		});
		for (const [path, content] of Object.entries(files)) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		delete global.app;
		delete global.commands;
		delete global.config;
		process.env.ROOT_PATH = root;
		app = await getApp();
	});

	afterAll(() => rmSync(root, { recursive: true, force: true }));

	test("has a sample of every node whose file deletion, paste and undo follow", () => {
		expect(Object.keys(NODES).sort()).toEqual(Object.keys(FILE_ATTRS).sort());
	});

	test.each(ELEMENTS.map(([name, , file], index) => [name, file, index] as const))(
		"is found when %s shows it",
		async (_, file, index) => {
			const catalog = await app.wm.current().getCatalog("docs", new TestContext());
			const parse = async (article: Article) => {
				await parseContent(article, catalog, new TestContext(), app.parser, app.parserContextFactory);
			};

			const { referrers } = await findFileReferrers(catalog, new Path(`docs/files/${file}`), () => false, parse);

			expect(referrers.map((article) => article.ref.path.value)).toContain(`docs/use/a${index}.md`);
		},
	);
});
