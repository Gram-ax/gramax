import { ArticleParent } from "@components/Article/ArticleRenderer";
import { useArticleTabsStore } from "@ext/markdown/elements/tabs/logic/ArticleTabsStore";
import useTabsBlockKey from "@ext/markdown/elements/tabs/logic/useTabsBlockKey";
import { act, render } from "@testing-library/react";
import { type ReactElement, useRef } from "react";

jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: unknown) => unknown) =>
		selector({ data: { ref: { path: "catalog/article", storageId: "storage" } } }),
}));

const TabsProbe = ({ id }: { id: string }): ReactElement => {
	const rootRef = useRef<HTMLDivElement>(null);
	const key = useTabsBlockKey(rootRef);

	return <div data-component="tabs" data-key={key ?? "none"} data-testid={id} ref={rootRef} />;
};

const keyOf = (container: HTMLElement, id: string) =>
	container.querySelector(`[data-testid="${id}"]`).getAttribute("data-key");

describe("useTabsBlockKey", () => {
	it("resolves the block index on the first mount inside the article", () => {
		const { container } = render(
			<ArticleParent>
				<TabsProbe id="first" />
				<p>between</p>
				<TabsProbe id="second" />
			</ArticleParent>,
		);

		expect(keyOf(container, "first")).toBe("catalog/article#0");
		expect(keyOf(container, "second")).toBe("catalog/article#1");
	});

	it("moves the existing block to the next index when a block is inserted before it", () => {
		const Article = ({ withInserted }: { withInserted: boolean }) => (
			<ArticleParent>
				{withInserted && <TabsProbe id="inserted" />}
				<TabsProbe id="existing" />
			</ArticleParent>
		);
		const { container, rerender } = render(<Article withInserted={false} />);
		expect(keyOf(container, "existing")).toBe("catalog/article#0");

		act(() => rerender(<Article withInserted={true} />));

		expect(keyOf(container, "inserted")).toBe("catalog/article#0");
		expect(keyOf(container, "existing")).toBe("catalog/article#1");
	});

	it("moves the remaining block back when the block before it is removed", () => {
		const Article = ({ withFirst }: { withFirst: boolean }) => (
			<ArticleParent>
				{withFirst && <TabsProbe id="first" />}
				<TabsProbe id="second" />
			</ArticleParent>
		);
		const { container, rerender } = render(<Article withFirst={true} />);
		expect(keyOf(container, "second")).toBe("catalog/article#1");

		act(() => rerender(<Article withFirst={false} />));

		expect(keyOf(container, "second")).toBe("catalog/article#0");
	});

	it("keeps the block count out of the persisted state", () => {
		const { unmount } = render(
			<ArticleParent>
				<TabsProbe id="only" />
			</ArticleParent>,
		);
		unmount();

		expect(useArticleTabsStore.getState().blocksVersion).toBeGreaterThan(0);
		expect(JSON.parse(localStorage.getItem("gx-article-tabs")).state).toEqual({ active: {} });
	});

	it("has no key in a diff view, which renders the article content outside the article", () => {
		const { container } = render(
			<div className="article-layout">
				<div className="article-body">
					<TabsProbe id="old" />
					<TabsProbe id="new" />
				</div>
			</div>,
		);

		expect(keyOf(container, "old")).toBe("none");
		expect(keyOf(container, "new")).toBe("none");
	});

	it("has no key outside the article", () => {
		const { container } = render(
			<div>
				<TabsProbe id="only" />
			</div>,
		);

		expect(keyOf(container, "only")).toBe("none");
	});
});
