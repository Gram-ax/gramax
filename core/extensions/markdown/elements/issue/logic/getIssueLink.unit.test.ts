import type { JSONContent } from "@tiptap/core";
import { issueHandler } from "../pdf/issue";
import HTMLIssue from "../render/HTMLIssue";
import { issueWordLayout } from "../word/issue";
import getIssueLink from "./getIssueLink";

describe("getIssueLink", () => {
	const original = process.env.ISSUE_TRACKER_URL;

	afterEach(() => {
		if (original === undefined) delete process.env.ISSUE_TRACKER_URL;
		else process.env.ISSUE_TRACKER_URL = original;
	});

	test("falls back to an anchor when ISSUE_TRACKER_URL is unset", () => {
		delete process.env.ISSUE_TRACKER_URL;
		expect(getIssueLink("DR-1")).toBe("#DR-1");
	});

	test("builds a tracker URL from ISSUE_TRACKER_URL without duplicate slashes", () => {
		process.env.ISSUE_TRACKER_URL = "https://tracker.example.com/issue";
		expect(getIssueLink("DR-1")).toBe("https://tracker.example.com/issue/DR-1");

		process.env.ISSUE_TRACKER_URL = "https://tracker.example.com/issue/";
		expect(getIssueLink("DR-1")).toBe("https://tracker.example.com/issue/DR-1");
	});

	test("HTMLIssue keeps anchor fallback as-is without calling getApiArticleResource", () => {
		delete process.env.ISSUE_TRACKER_URL;
		const getApiArticleResource = jest.fn((href: string) => `/api/${href}`);
		const render = HTMLIssue({ getApiArticleResource } as never);
		const el = render({ id: "DR-1" });

		expect(el.props.href).toBe("#DR-1");
		expect(getApiArticleResource).not.toHaveBeenCalled();
	});

	test("PDF issueHandler omits external link when ISSUE_TRACKER_URL is unset and includes it when set", () => {
		const node = { attrs: { id: "DR-1" } } as JSONContent;

		delete process.env.ISSUE_TRACKER_URL;
		const [plain] = issueHandler(node);
		expect(plain.text).toBe("DR-1");
		expect(plain.link).toBeUndefined();

		process.env.ISSUE_TRACKER_URL = "https://tracker.example.com/issue";
		const [linked] = issueHandler(node);
		expect(linked.link).toBe("https://tracker.example.com/issue/DR-1");
	});

	test("Word issueWordLayout skips ExternalHyperlink when ISSUE_TRACKER_URL is unset", async () => {
		const tag = { attrs: { id: "DR-1" } } as JSONContent;

		delete process.env.ISSUE_TRACKER_URL;
		const plain = await issueWordLayout({ tag, addOptions: {} } as never);
		expect(plain).toHaveLength(1);
		expect(plain[0].constructor.name).not.toBe("ExternalHyperlink");

		process.env.ISSUE_TRACKER_URL = "https://tracker.example.com/issue";
		const linked = await issueWordLayout({ tag, addOptions: {} } as never);
		expect(linked).toHaveLength(1);
		expect(linked[0].constructor.name).toBe("ExternalHyperlink");
	});
});
