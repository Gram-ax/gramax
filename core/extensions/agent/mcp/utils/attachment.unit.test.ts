/**
 * @jest-environment node
 */

import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import type { ToolExecutionContext } from "../tool";
import { Attachment } from "./attachment";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "docportal"),
}));

const getExecutingEnvironment: jest.Mock = jest.requireMock("@app/resolveModule/env").getExecutingEnvironment;

describe("Attachment.load", () => {
	beforeEach(() => getExecutingEnvironment.mockReturnValue("web"));
	afterEach(() => jest.restoreAllMocks());

	test("explains a browser-blocked url in the web app", async () => {
		jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

		const load = Attachment.load({ kind: "url", url: "https://example.com/a.pdf" }, {} as ToolExecutionContext);

		await expect(load).rejects.toThrow(MCP_PROMPT_MAP.httpRequest.browserBlocked);
	});
});
