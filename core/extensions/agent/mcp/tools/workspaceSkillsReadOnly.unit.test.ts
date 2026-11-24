import type { ToolExecutionContext, ToolExecutionResult } from "../tool";
import { runCreateCatalogItem } from "./createCatalogItem";
import { runDeleteCatalogItem } from "./deleteCatalogItem";
import { runMoveCatalogItem } from "./moveCatalogItem";
import { runReplaceCatalogItem } from "./replaceCatalogItem";
import { runSaveChatAttachment } from "./saveChatAttachment";
import { runWriteCatalogItem } from "./writeCatalogItem";

const REFUSAL =
	"Workspace skills are read-only. Create a catalog skill instead, or ask the user to edit the skill in the shared materials catalog.";

const untouchable = (name: string) =>
	new Proxy(
		{},
		{
			get: (_, key) => {
				throw new Error(`a write to @workspace reached ${name}.${String(key)}`);
			},
		},
	) as never;

const call = (run: (context: ToolExecutionContext) => Promise<ToolExecutionResult>, input: Record<string, unknown>) =>
	run({
		app: untouchable("app"),
		ctx: untouchable("ctx"),
		commands: untouchable("commands"),
		tools: [],
		input: { catalogName: "@workspace", ...input },
	});

describe("a write addressed to the workspace skills", () => {
	test.each([
		["create_catalog_item", runCreateCatalogItem, { itemPath: "@skills/New", title: "New" }],
		["write_catalog_item", runWriteCatalogItem, { itemPath: "@skills/Style", content: "changed" }],
		[
			"replace_catalog_item",
			runReplaceCatalogItem,
			{ itemPath: "@skills/Style", oldContent: "a", newContent: "b" },
		],
		["delete_catalog_item", runDeleteCatalogItem, { itemPath: "@skills/Style" }],
		["move_catalog_item", runMoveCatalogItem, { fromItemPath: "@skills/Style", toItemPath: "@skills/Tone" }],
		[
			"save_chat_attachment",
			runSaveChatAttachment,
			{ attachmentItemPath: "@attachments/a.png", targetItemPath: "@skills/Style" },
		],
	])("%s is refused before anything is read or written", async (_name, run, input) => {
		const result = await call(run, input);

		expect(result).toMatchObject({ ok: false, error: REFUSAL });
	});
});
