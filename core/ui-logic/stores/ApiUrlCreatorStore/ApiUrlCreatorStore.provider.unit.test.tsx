import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { useApi } from "@core-ui/hooks/useApi";
import {
	ApiUrlCreatorStoreProvider,
	useApiUrlCreator,
	useGetApiUrlCreator,
} from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { act, render } from "@testing-library/react";
import { memo } from "react";

const mockRequested: string[] = [];

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => async (url: { toString(): string }) => {
		mockRequested.push(url.toString());
		return { ok: true, status: 200, json: async () => ({}) };
	},
}));

const creatorFor = (articlePath: string) => new ApiUrlCreator("", "docs", articlePath);

const renderInProvider = (creator: ApiUrlCreator, probe: JSX.Element) => {
	const view = render(<ApiUrlCreatorStoreProvider value={creator}>{probe}</ApiUrlCreatorStoreProvider>);
	return (next: ApiUrlCreator) =>
		view.rerender(<ApiUrlCreatorStoreProvider value={next}>{probe}</ApiUrlCreatorStoreProvider>);
};

describe("ApiUrlCreatorStoreProvider, on an article switch", () => {
	beforeEach(() => {
		mockRequested.length = 0;
	});

	test("does not re-render a component that only reads the creator on demand", () => {
		const getters: (() => ApiUrlCreator)[] = [];
		const Probe = memo(() => {
			getters.push(useGetApiUrlCreator());
			return null;
		});
		const next = creatorFor("docs/b.md");

		const switchArticle = renderInProvider(creatorFor("docs/a.md"), <Probe />);
		act(() => switchArticle(next));

		expect(getters).toHaveLength(1);
		expect(getters[0]()).toBe(next);
	});

	test("re-renders a component that renders from the creator", () => {
		const seen: ApiUrlCreator[] = [];
		const Probe = memo(() => {
			seen.push(useApiUrlCreator());
			return null;
		});
		const next = creatorFor("docs/b.md");

		const switchArticle = renderInProvider(creatorFor("docs/a.md"), <Probe />);
		act(() => switchArticle(next));

		expect(seen.at(-1)).toBe(next);
	});

	test("keeps the creator when the parent re-renders with the same one", () => {
		const seen: ApiUrlCreator[] = [];
		const Probe = memo(() => {
			seen.push(useApiUrlCreator());
			return null;
		});
		const creator = creatorFor("docs/a.md");

		const rerender = renderInProvider(creator, <Probe />);
		act(() => rerender(creator));

		expect(seen).toHaveLength(1);
	});

	test("keeps useApi's call and sends it to the new article", async () => {
		const calls: (() => unknown)[] = [];
		const Probe = memo(() => {
			const { call } = useApi({ url: (api) => api.getArticleEditorContent() });
			calls.push(call);
			return null;
		});

		const switchArticle = renderInProvider(creatorFor("docs/a.md"), <Probe />);
		act(() => switchArticle(creatorFor("docs/b.md")));
		await act(async () => {
			await calls.at(-1)();
		});

		expect(new Set(calls).size).toBe(1);
		expect(mockRequested).toEqual([expect.stringContaining("articlePath=docs%2Fb.md")]);
	});
});
