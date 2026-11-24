import type { PageProps } from "@components/Pages/models/Pages";
import UiLanguage from "@ext/localization/core/model/UiLanguage";
import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { act, renderHook } from "@testing-library/react";
import { fetchPageData, usePortalPageData } from "./usePortalPageData";

const page = (title: string, content: string = null) =>
	({
		page: "article",
		context: { language: { content } },
		data: {
			articleProps: { title },
			catalogProps: { title: "Docs", notFound: false, language: "ru", supportedLanguages: ["ru", "en"] },
		},
	}) as unknown as PageProps;

/** Answers each page request only when the test says so, in whatever order it says. */
const holdPageRequests = () => {
	const answers = new Map<string, (data: PageProps) => void>();
	global.fetch = jest.fn(
		(url: string) =>
			new Promise((resolve) => {
				const path = new URL(url, "http://portal").searchParams.get("path");
				answers.set(path, (data) => resolve({ ok: true, json: async () => data }));
			}),
	) as never;
	return (path: string, data: PageProps) => act(async () => answers.get(path)(data));
};

describe("docportal page data", () => {
	test("sends the target content language and the current interface language", async () => {
		const fetchMock = jest.fn(async () => ({ ok: true, json: async () => ({}) }));
		global.fetch = fetchMock as never;
		const previousLanguage = getCachedSetting("general.language");
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);

		try {
			await fetchPageData("/docs/en/whats-new");
		} finally {
			cachedSettingsStore.getState().set("general.language", previousLanguage);
		}

		expect(fetchMock).toHaveBeenCalledWith("/api/page/getPageData?path=%2Fdocs%2Fen%2Fwhats-new&mode=read", {
			headers: { "x-gramax-language": "en", "x-gramax-ui-language": "ru" },
		});
	});

	test("a page the reader already left does not replace the next one when it arrives late", async () => {
		const answer = holdPageRequests();
		const { result, rerender } = renderHook(({ path }) => usePortalPageData(path, page("Start")), {
			initialProps: { path: "/docs/start" },
		});

		rerender({ path: "/docs/heavy" });
		rerender({ path: "/docs/light" });
		await answer("/docs/light", page("Light"));
		await answer("/docs/heavy", page("Heavy"));

		expect(result.current.pageData).toEqual(page("Light"));
	});

	test("switching to a translation gives the document the language of the page it shows", async () => {
		const answer = holdPageRequests();
		const { rerender } = renderHook(({ path }) => usePortalPageData(path, page("Start")), {
			initialProps: { path: "/docs/start" },
		});

		rerender({ path: "/docs/en/start" });
		await answer("/docs/en/start", page("Start", "en"));
		expect(document.documentElement.lang).toBe("en");

		rerender({ path: "/docs/start" });
		await answer("/docs/start", page("Start"));
		expect(document.documentElement.lang).toBe("ru");
	});
});
