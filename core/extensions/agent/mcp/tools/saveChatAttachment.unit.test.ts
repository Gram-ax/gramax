jest.mock("../../core/agentMode", () => ({ getAgentMode: () => "full" }));
jest.mock("../utils/attachmentResource", () => ({ saveAttachmentAsResource: jest.fn(async () => "docs/shot.png") }));

import { LinkAdapter } from "../parser/adapters/linkAdapter";
import { AgentFileHandler } from "../parser/agentFileHandler";
import type { ToolExecutionContext } from "../tool";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { runSaveChatAttachment } from "./saveChatAttachment";

const save = () => {
	const fileHandles = new AgentFileHandler();
	fileHandles.attach({ originalFilename: "shot.png", storagePath: "shot.png", size: 0, mime: "" });
	const catalog = { getRootCategory: () => ({ ref: { path: { value: "docs/_index.md" } } }) };
	return runSaveChatAttachment({
		input: { attachmentItemPath: "@attachments/a1", catalogName: "docs", targetItemPath: "" },
		sessionId: "chat",
		app: {
			agentManager: { sessions: { fileHandles: () => fileHandles } },
			wm: { current: () => ({ getCatalog: async () => catalog }) },
		},
	} as unknown as ToolExecutionContext);
};

describe("runSaveChatAttachment", () => {
	beforeEach(() => {
		jest.spyOn(CatalogItemLookup, "fromCatalogItem").mockReturnValue({
			asAgentJSON: () => ({ catalogName: "docs", itemPath: "" }),
		} as never);
		jest.spyOn(LinkAdapter, "toAgentResource").mockResolvedValue({
			kind: "resource",
			catalogName: "docs",
			articleItemPath: "",
			resourceName: "shot.png",
		});
	});

	afterEach(() => jest.restoreAllMocks());

	test("reports the catalog as changed so the git index is refreshed", async () => {
		expect(await save()).toMatchObject({ ok: true, navChanged: true });
	});
});
