import issueUrl from "./issueUrl";

// The service reads a React context, and outside a render there is none, so the page conf is stubbed.
let mockConf: { version: string; isRelease: boolean; enterprise?: { gesUrl: string } } | undefined;
let mockIsLogged = false;
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return mockConf && { conf: mockConf, isLogged: mockIsLogged };
		},
	},
}));
jest.mock("@core/utils/getAppVersion", () => (version: string) => version);

const params = (url: string) => new URL(url).searchParams;

describe("issueUrl", () => {
	beforeEach(() => {
		mockConf = undefined;
		mockIsLogged = false;
	});

	it("keeps personal data out of the public form", () => {
		const logs = params(issueUrl({ details: "Failed for reader@example.com at /Users/reader/catalog" })).get(
			"logs",
		);

		expect(logs).not.toContain("reader@example.com");
		expect(logs).not.toContain("/Users/reader");
	});

	it("opens the bug form with the stack fenced in the logs field", () => {
		const query = params(issueUrl({ details: "Error: boom\n    at f (a.ts:1:1)" }));

		expect(query.get("template")).toBe("bug_report.yaml");
		expect(query.get("logs")).toBe("```\nError: boom\n    at f (a.ts:1:1)\n```");
	});

	it("puts the trace code into its own field", () => {
		expect(params(issueUrl({ traceId: "1a2b3c4d" })).get("trace-id")).toBe("trace-1a2b3c4d");
	});

	it("keeps the head of a long stack so the url stays under GitHub's limit", () => {
		const url = issueUrl({ details: `head\n${"x".repeat(10_000)}` });
		const logs = params(url).get("logs");

		expect(logs.startsWith("```\nhead\n")).toBe(true);
		expect(logs).toContain("truncated");
		expect(url.length).toBeLessThan(8000);
	});

	it("measures the limit on the encoded url, where cyrillic takes six characters", () => {
		expect(issueUrl({ details: "Ж".repeat(5000) }).length).toBeLessThan(8000);
	});

	it("puts the build on top of the stack, and sends it alone when there is no stack", () => {
		mockConf = { version: "2026.9.1", isRelease: true };

		expect(params(issueUrl({ details: "Error: boom" })).get("logs")).toBe(
			"```\nVersion: 2026.9.1\nError: boom\n```",
		);
		expect(params(issueUrl()).get("logs")).toBe("```\nVersion: 2026.9.1\n```");
	});

	it("leaves the build out where the installation hides it from anonymous readers", () => {
		mockConf = { version: "2026.9.1", isRelease: true, enterprise: { gesUrl: "https://ges.example" } };

		expect(params(issueUrl({ details: "Error: boom" })).get("logs")).toBe("```\nError: boom\n```");
		mockIsLogged = true;
		expect(params(issueUrl({ details: "Error: boom" })).get("logs")).toContain("Version: 2026.9.1");
	});

	it("sends no logs field when there is nothing to send", () => {
		expect(params(issueUrl()).has("logs")).toBe(false);
	});
});
