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

describe("Attachment in docportal read-only mode", () => {
	beforeEach(() => getExecutingEnvironment.mockReturnValue("docportal"));
	afterEach(() => jest.restoreAllMocks());

	test("accepts article resources and rejects chat attachments and external urls", () => {
		expect(Attachment.parsePath("@resources/r1")).toEqual({ kind: "file", address: "@resources/r1" });
		expect(() => Attachment.parsePath("@attachments/a1")).toThrow("attachmentItemPath must be @resources/r<n>");
		expect(() => Attachment.parsePath("https://example.com/a.pdf")).toThrow(
			"attachmentItemPath must be @resources/r<n>",
		);
	});

	test("refuses to load external urls or save chat attachments", async () => {
		await expect(
			Attachment.load({ kind: "url", url: "https://example.com/a.pdf" }, {} as ToolExecutionContext),
		).rejects.toThrow("External URLs are not allowed in read-only mode");
		await expect(Attachment.saveText({} as ToolExecutionContext, "desc.md", "hello")).rejects.toThrow(
			"Chat attachments are not allowed in read-only mode",
		);
	});
});
