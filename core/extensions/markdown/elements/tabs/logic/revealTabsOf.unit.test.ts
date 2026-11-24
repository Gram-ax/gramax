/**
 * @jest-environment jsdom
 */

import { useArticleTabsStore } from "@ext/markdown/elements/tabs/logic/ArticleTabsStore";
import revealTabsOf from "@ext/markdown/elements/tabs/logic/revealTabsOf";

const tabsHtml = (key: string, active: number, bodies: string[]) =>
	`<div data-component="tabs" data-tabs-key="${key}" data-active-tab="${active}">${bodies
		.map((body, idx) => `<div class="tab" data-tab-index="${idx}">${body}</div>`)
		.join("")}</div>`;

const mount = (html: string) => {
	document.body.innerHTML = html;
};

const target = () => document.getElementById("target") as HTMLElement;

const syncActiveAttributes = () => {
	const { active } = useArticleTabsStore.getState();
	for (const root of document.querySelectorAll<HTMLElement>("[data-tabs-key]"))
		root.dataset.activeTab = `${active[root.dataset.tabsKey] ?? 0}`;
};

beforeEach(() => {
	useArticleTabsStore.setState({ active: {} });
});

describe("revealTabsOf", () => {
	it("opens every tab on the way to a nested heading", () => {
		const inner = tabsHtml("a#1", 0, ["inner first", '<h2 id="target">Target</h2>']);
		mount(tabsHtml("a#0", 0, ["outer first", inner]));

		const switched = revealTabsOf(target());

		expect(switched).toBe(true);
		expect(useArticleTabsStore.getState().active).toEqual({ "a#0": 1, "a#1": 1 });
	});

	it("reports nothing to switch once the tabs are open", () => {
		const inner = tabsHtml("a#1", 0, ["inner first", '<h2 id="target">Target</h2>']);
		mount(tabsHtml("a#0", 0, ["outer first", inner]));

		revealTabsOf(target());
		syncActiveAttributes();

		expect(revealTabsOf(target())).toBe(false);
	});

	it("leaves an element outside tabs alone", () => {
		mount(`<h2 id="target">Target</h2>${tabsHtml("a#0", 0, ["first", "second"])}`);

		expect(revealTabsOf(target())).toBe(false);
		expect(useArticleTabsStore.getState().active).toEqual({});
	});

	it("leaves a tab of the active index alone", () => {
		mount(tabsHtml("a#0", 1, ["first", '<h2 id="target">Target</h2>']));

		expect(revealTabsOf(target())).toBe(false);
		expect(useArticleTabsStore.getState().active).toEqual({});
	});
});
