import Path from "@core/FileProvider/Path/Path";
import type { ToolExecutionContext } from "../tool";
import { runSearchFiles } from "./searchFiles";

const createContext = (query: string, files: Record<string, string>) => {
	const fp = {
		getItems: async () => Object.keys(files).map((name) => ({ type: "file", path: new Path(`docs/${name}`) })),
		read: async (path: Path) => files[path.nameWithExtension],
	};
	const catalog = { basePath: new Path("docs"), getRepositoryRelativePath: (path: Path) => path };
	return {
		input: { query, catalogName: "docs" },
		app: {
			wm: { current: () => ({ getFileProvider: () => fp, getCatalog: async () => catalog }) },
			agentManager: { sessions: { fileHandles: () => undefined } },
		},
	} as unknown as ToolExecutionContext;
};

describe("runSearchFiles", () => {
	test("finds a block label in the raw XML of an uncompressed .drawio file", async () => {
		const result = await runSearchFiles(
			createContext("Биллинг", {
				"схема.drawio":
					'<mxGraphModel><root><mxCell id="a" value="Биллинг" vertex="1" /></root></mxGraphModel>',
				"отчёт.pdf": "Биллинг",
			}),
		);

		expect(result).toMatchObject({ ok: true, data: { hits: [{ filePath: "docs/схема.drawio" }] } });
	});
});
