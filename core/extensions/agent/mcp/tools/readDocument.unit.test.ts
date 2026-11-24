import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { AgentFileHandler } from "../parser/agentFileHandler";
import type { ToolExecutionContext } from "../tool";
import { runReadDocument } from "./readDocument";

const createContext = (attachmentItemPath: string, fileHandles: AgentFileHandler, files: Record<string, string> = {}) =>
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
									bytes: new TextEncoder().encode(files[storagePath]),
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

describe("runReadDocument", () => {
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
});
