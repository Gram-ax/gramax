import type { AgentMode } from "../../core/agentMode";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import type { ToolExecutionContext } from "../tool";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { runReadCatalogItem } from "./readCatalogItem";

let mockMode: AgentMode = "full";
jest.mock("../../core/agentMode", () => ({ getAgentMode: () => mockMode }));

const input = { catalogName: "docs", itemPath: "@properties" };
const context = {
	input,
	app: { agentManager: { sessions: { fileHandles: () => ({}) } } },
	sessionId: "sess-1",
} as unknown as ToolExecutionContext;

describe("runReadCatalogItem @properties", () => {
	beforeEach(() => {
		jest.spyOn(AgentResourcesProvider, "getSkill").mockResolvedValue(null);
		jest.spyOn(CatalogItemLookup, "getReadableCatalog").mockResolvedValue({
			props: { properties: [{ id: "Docs", name: "Docs", type: "Flag" }] },
		} as never);
		jest.spyOn(CatalogItemLookup, "resolveReadable").mockResolvedValue(null);
	});

	test("returns the property definitions in the editor", async () => {
		mockMode = "full";

		expect(await runReadCatalogItem(context)).toMatchObject({
			ok: true,
			data: { itemPath: "@properties", content: expect.stringContaining("id: Docs") },
		});
	});

	test.each([{ headingId: "intro" }, { fromLine: 1, toLine: 2 }])("is read only whole, not by %o", async (part) => {
		mockMode = "full";

		expect(await runReadCatalogItem({ ...context, input: { ...input, ...part } })).toMatchObject({
			ok: false,
			error: expect.stringContaining("is read whole"),
		});
	});

	test("is not found on the docportal, where some properties are hidden", async () => {
		mockMode = "readOnly";

		expect(await runReadCatalogItem(context)).toMatchObject({ ok: false });
	});
});
