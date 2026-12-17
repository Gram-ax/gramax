import type { AgentMode } from "../../core/agentMode";

let mockMode: AgentMode = "full";
jest.mock("../../core/agentMode", () => ({ getAgentMode: () => mockMode }));

import { initBackendModules } from "@app/resolveModule/backend";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { LinkAdapter } from "../parser/adapters/linkAdapter";
import { AgentFileHandler } from "../parser/agentFileHandler";
import type { ToolExecutionContext } from "../tool";
import { runReadDocument } from "./readDocument";

const createContext = (
	attachmentItemPath: string,
	fileHandles: AgentFileHandler,
	files: Record<string, string | Uint8Array> = {},
) =>
	({
		input: { attachmentItemPath },
		app: {
			agentManager: {
				sessions: { fileHandles: () => fileHandles },
				attachments: {
					read: jest.fn(async (_sessionId: string, storagePath: string) =>
						storagePath in files
							? {
									filename: storagePath.split("/").at(-1),
									bytes:
										typeof files[storagePath] === "string"
											? new TextEncoder().encode(files[storagePath])
											: files[storagePath],
								}
							: null,
					),
				},
			},
			wm: { current: () => ({ getContextlessCatalog: async () => null }) },
		},
		sessionId: "sess-1",
	}) as unknown as ToolExecutionContext;

const withAttachment = (originalFilename: string) => {
	const handles = new AgentFileHandler();
	const storagePath = `sessions/sess-1/attachments/x/${originalFilename}`;
	handles.attach({ originalFilename, storagePath, size: 1, mime: "" });
	return { handles, storagePath };
};

const errorOf = (result: unknown) => (result as { error: string }).error;
const pngWithDrawio = (xml: string): Uint8Array => {
	const data = Buffer.concat([Buffer.from("mxGraphModel"), Buffer.from([0]), Buffer.from(encodeURIComponent(xml))]);
	const chunk = Buffer.alloc(12 + data.length);
	chunk.writeUInt32BE(data.length, 0);
	chunk.write("tEXt", 4);
	data.copy(chunk, 8);
	return Uint8Array.from(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk]));
};

beforeAll(async () => {
	await initBackendModules();
});

describe("runReadDocument", () => {
	beforeEach(() => {
		mockMode = "full";
	});

	test("reads an attachment by its number", async () => {
		const { handles, storagePath } = withAttachment("Отчёт (1).txt");
		const result = await runReadDocument(createContext("@attachments/a1", handles, { [storagePath]: "привет" }));
		expect(result).toMatchObject({ ok: true, data: { attachmentItemPath: "@attachments/a1", content: "привет" } });
	});

	test("tells the model what to do with an image instead of a bare file type error", async () => {
		const { handles, storagePath } = withAttachment("Схема № 2 (копия) — финал.webp");
		const result = await runReadDocument(createContext("@attachments/a1", handles, { [storagePath]: "x" }));
		expect(result).toMatchObject({ ok: false, error: MCP_PROMPT_MAP.readDocument.image });
	});

	test.each(["процесс.drawio", "процесс.svg"])("reads a draw.io diagram from %s", async (filename) => {
		const { handles, storagePath } = withAttachment(filename);
		const diagram = '<mxGraphModel><root><mxCell id="a" value="Заявка" vertex="1" /></root></mxGraphModel>';
		const source = filename.endsWith(".svg")
			? `<svg content="${diagram.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")}" />`
			: diagram;
		const result = await runReadDocument(createContext("@attachments/a1", handles, { [storagePath]: source }));
		expect(result).toMatchObject({ ok: true, data: { content: expect.stringContaining('"format":"drawio"') } });
		expect(result).toMatchObject({ ok: true, data: { content: expect.stringContaining('"text":"Заявка"') } });
	});

	test("reads a draw.io diagram embedded into PNG before treating it as an image", async () => {
		const { handles, storagePath } = withAttachment("процесс.png");
		const xml = '<mxGraphModel><root><mxCell id="a" value="Из PNG" vertex="1" /></root></mxGraphModel>';
		const result = await runReadDocument(
			createContext("@attachments/a1", handles, { [storagePath]: pngWithDrawio(xml) }),
		);
		expect(result).toMatchObject({ ok: true, data: { content: expect.stringContaining('"text":"Из PNG"') } });
	});

	test("treats a malformed svg as an image", async () => {
		const { handles, storagePath } = withAttachment("схема.svg");
		const source = '<svg content="x"><g></svg>';
		const result = await runReadDocument(createContext("@attachments/a1", handles, { [storagePath]: source }));
		expect(result).toMatchObject({ ok: false, error: MCP_PROMPT_MAP.readDocument.image });
	});

	test("refuses an address by name and points to the numbers", async () => {
		const { handles } = withAttachment("notes.txt");
		expect(errorOf(await runReadDocument(createContext("@attachments/notes.txt", handles)))).toContain(
			MCP_PROMPT_MAP.fileAddress.byName,
		);
		expect(errorOf(await runReadDocument(createContext("docs/guides/setup@resources/a.pdf", handles)))).toContain(
			MCP_PROMPT_MAP.fileAddress.byName,
		);
	});

	test("names the right address for a number under the other prefix", async () => {
		const { handles } = withAttachment("notes.txt");
		expect(errorOf(await runReadDocument(createContext("@resources/a1", handles)))).toContain("@attachments/a1");
	});

	test("tells the model to re-read the document for a number never issued in this chat", async () => {
		const result = await runReadDocument(createContext("@resources/r9", new AgentFileHandler()));
		expect(errorOf(result)).toContain(`@resources/r9: ${MCP_PROMPT_MAP.fileAddress.unknown}`);
	});

	test("tells the model the file is gone for a number whose file no longer exists", async () => {
		const handles = new AgentFileHandler();
		handles.issue({
			kind: "resource",
			catalogName: "docs",
			articleItemPath: "guides/setup",
			resourceName: "a.pdf",
		});
		expect(errorOf(await runReadDocument(createContext("@resources/r1", handles)))).toContain(
			MCP_PROMPT_MAP.fileAddress.missing,
		);
	});

	describe("read-only mode (docportal)", () => {
		beforeEach(() => {
			mockMode = "readOnly";
		});

		afterEach(() => {
			jest.restoreAllMocks();
		});

		test("reads text and spreadsheet article resources", async () => {
			const handles = new AgentFileHandler();
			handles.issue({
				kind: "resource",
				catalogName: "docs",
				articleItemPath: "guides/setup",
				resourceName: "notes.txt",
			});
			handles.issue({
				kind: "resource",
				catalogName: "docs",
				articleItemPath: "guides/setup",
				resourceName: "data.csv",
			});
			jest.spyOn(LinkAdapter, "readResource")
				.mockResolvedValueOnce(Buffer.from("текст ресурса"))
				.mockResolvedValueOnce(Buffer.from("a,b\n1,2"));

			expect(await runReadDocument(createContext("@resources/r1", handles))).toMatchObject({
				ok: true,
				data: { attachmentItemPath: "@resources/r1", content: "текст ресурса" },
			});
			expect(await runReadDocument(createContext("@resources/r2", handles))).toMatchObject({
				ok: true,
				data: { attachmentItemPath: "@resources/r2", content: "a,b\n1,2" },
			});
		});

		test("rejects chat attachments and external urls", async () => {
			const { handles } = withAttachment("notes.txt");
			expect(errorOf(await runReadDocument(createContext("@attachments/a1", handles)))).toContain(
				"attachmentItemPath must be @resources/r<n>",
			);
			expect(errorOf(await runReadDocument(createContext("https://example.com/a.txt", handles)))).toContain(
				"attachmentItemPath must be @resources/r<n>",
			);
		});
	});
});
