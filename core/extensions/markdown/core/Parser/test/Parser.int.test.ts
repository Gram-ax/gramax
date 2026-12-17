import UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import { getParserTestData } from "./getParserTestData";
import MarkdownTestData from "./MarkdownTestData.json";

type MarkdownTestDataType = {
	text: { legacy?: string; xml: string };
	html: string;
	resources?: string[];
};

jest.mock("react", () => ({
	...jest.requireActual("react"),
	useLayoutEffect: jest.requireActual("react").useEffect,
}));

describe("MarkdownParser", () => {
	let prevIssueTrackerUrl: string | undefined;

	beforeAll(() => {
		prevIssueTrackerUrl = process.env.ISSUE_TRACKER_URL;
		delete process.env.ISSUE_TRACKER_URL;
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);

		global.ResizeObserver = jest.fn().mockImplementation(() => ({
			observe: jest.fn(),
			unobserve: jest.fn(),
			disconnect: jest.fn(),
		}));
	});

	afterAll(() => {
		if (prevIssueTrackerUrl === undefined) delete process.env.ISSUE_TRACKER_URL;
		else process.env.ISSUE_TRACKER_URL = prevIssueTrackerUrl;
	});

	describe("правильно преобразует компонент", () => {
		for (const [key, value] of Object.entries(MarkdownTestData)) {
			value.forEach((obj: MarkdownTestDataType, idx: number) => {
				describe(`${key} №${idx + 1} в`, () => {
					let result: Awaited<ReturnType<typeof getComponentHTML>>;

					beforeAll(async () => {
						result = await getComponentHTML(obj.text.xml);
					});

					test("HTML", () => {
						expect(result.html).toEqual(obj.html);
					});

					if (obj.text.legacy)
						test("HTML из legacy", async () => {
							expect((await getComponentHTML(obj.text.legacy)).html).toEqual(obj.html);
						});

					if (obj.resources)
						test("ресурсы", () => {
							expect(result.resources).toBeDefined();
							expect(obj.resources).toBeDefined();

							const resources = result.resources.map((res) => res.value);
							expect(resources?.sort()).toEqual(obj.resources.sort());
						});
				});
			});
		}
	});
});

async function getComponentHTML(componentText: string) {
	const { parser, parseContext } = await getParserTestData();
	const content = await parser.parse(componentText, parseContext, "requestURL.com");
	const allHTML = parser.getHtml(content.tree, parseContext, "requestURL.com");
	const resources = content.parsedContext.getResourceManager().resources;

	return {
		html: getChildrenHTML(allHTML),
		resources,
	};
}

function getChildrenHTML(html: string): string {
	const matches = /<article>([\s\S]*?)<\/article>/gm.exec(html);
	if (!matches?.[1]) return "";
	return matches[1];
}
