import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import * as diagramErrors from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import { fetchOpenApiRefFiles } from "../resolveOpenApiRefs";

const creator = { getOpenApiAllRefFiles: () => "https://example.test/refs" } as unknown as ApiUrlCreator;

describe("Loading external OpenAPI references", () => {
	afterEach(() => jest.restoreAllMocks());

	test("a recognized connection failure keeps the unresolved-ref fallback without a bug report", async () => {
		jest.spyOn(FetchService, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		expect(await fetchOpenApiRefFiles(creator, "./api.yaml", "spec")).toEqual({});
		expect(report).not.toHaveBeenCalled();
	});

	test("malformed backend JSON is reported before the unresolved-ref fallback", async () => {
		const error = new SyntaxError("invalid backend JSON");
		jest.spyOn(FetchService, "fetch").mockResolvedValue({
			ok: true,
			json: async () => {
				throw error;
			},
		} as never);
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		expect(await fetchOpenApiRefFiles(creator, "./api.yaml", "spec")).toEqual({});
		expect(report).toHaveBeenCalledWith(error, { type: "OpenApi", phase: "load-refs" });
	});

	test("a backend failure is reported under one name for every spec, with the request in the cause", async () => {
		jest.spyOn(FetchService, "fetch").mockResolvedValue({
			ok: false,
			status: 503,
			statusText: "Service Unavailable",
			url: "https://example.test/refs?catalogName=private&src=./api.yaml",
		} as never);
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		expect(await fetchOpenApiRefFiles(creator, "./api.yaml", "spec")).toEqual({});
		const [reported, context] = report.mock.calls[0] as [Error, unknown];
		expect(context).toEqual({ type: "OpenApi", phase: "load-refs" });
		expect(reported.name).toBe("Error");
		expect(reported.message).toBe("OpenAPI references request returned HTTP 503");
		expect((reported.cause as Error).name).toBe(
			"POST https://example.test/refs?catalogName=private&src=./api.yaml",
		);
	});

	test("an unexpected URL-builder error is not swallowed as a user reference problem", async () => {
		const error = new TypeError("URL builder state is missing");
		const brokenCreator = {
			getOpenApiAllRefFiles: () => {
				throw error;
			},
		} as unknown as ApiUrlCreator;
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		expect(await fetchOpenApiRefFiles(brokenCreator, "./api.yaml", "spec")).toEqual({});
		expect(report).toHaveBeenCalledWith(error, { type: "OpenApi", phase: "load-refs" });
	});
});
