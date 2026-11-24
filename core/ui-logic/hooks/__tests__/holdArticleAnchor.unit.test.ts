/**
 * @jest-environment jsdom
 *
 * A link into an article, and the content it points at arriving late.
 */

import holdArticleAnchor from "@core-ui/hooks/holdArticleAnchor";
import { useArticleTabsStore } from "@ext/markdown/elements/tabs/logic/ArticleTabsStore";

const ANCHOR = "operation-getpost";

const settle = () => new Promise((resolve) => setTimeout(resolve, 40));

let scrollIntoView: jest.Mock;

const article = () => {
	document.body.innerHTML = '<div id="article"></div>';
	return document.getElementById("article") as HTMLElement;
};

const renderAnchor = (host: HTMLElement) => {
	host.innerHTML = `<div id="${ANCHOR}">Get a post</div>`;
};

beforeEach(() => {
	scrollIntoView = jest.fn();
	Element.prototype.scrollIntoView = scrollIntoView;
	window.location.hash = `#${ANCHOR}`;
});

describe("An article holds the anchor its address names", () => {
	// The block the link points at is loaded lazily: when the article appears there is nothing to scroll to.
	test("puts the anchor in place when it is drawn later", async () => {
		const host = article();
		const release = holdArticleAnchor(host, ANCHOR);

		await settle();
		expect(scrollIntoView).not.toHaveBeenCalled();

		renderAnchor(host);
		await settle();
		release();

		expect(scrollIntoView).toHaveBeenCalled();
	});

	test("lets go the moment the reader scrolls for themselves", async () => {
		const host = article();
		const release = holdArticleAnchor(host, ANCHOR);
		window.dispatchEvent(new Event("wheel"));

		renderAnchor(host);
		await settle();
		release();

		expect(scrollIntoView).not.toHaveBeenCalled();
	});

	test("lets go when the address names another anchor", async () => {
		const host = article();
		const release = holdArticleAnchor(host, ANCHOR);
		window.location.hash = "#operation-listposts";

		renderAnchor(host);
		await settle();
		release();

		expect(scrollIntoView).not.toHaveBeenCalled();
	});

	test("holds nothing when the address names no anchor", async () => {
		window.location.hash = "";
		const host = article();
		const release = holdArticleAnchor(host, ANCHOR);

		renderAnchor(host);
		await settle();
		release();

		expect(scrollIntoView).not.toHaveBeenCalled();
	});

	test("holds nothing once released", async () => {
		const host = article();
		holdArticleAnchor(host, ANCHOR)();

		renderAnchor(host);
		await settle();

		expect(scrollIntoView).not.toHaveBeenCalled();
	});

	test("opens the tab of the anchor and scrolls once the tab is shown", async () => {
		useArticleTabsStore.setState({ active: {} });
		const host = article();
		host.innerHTML = `<div data-component="tabs" data-tabs-key="a#0" data-active-tab="0">
			<div class="tab" data-tab-index="0">first</div>
			<div class="tab" data-tab-index="1"><div id="${ANCHOR}">Get a post</div></div>
		</div>`;
		const tabs = host.firstElementChild as HTMLElement;
		const unsubscribe = useArticleTabsStore.subscribe((state) => {
			tabs.dataset.activeTab = `${state.active["a#0"] ?? 0}`;
		});

		const release = holdArticleAnchor(host, ANCHOR);
		await settle();
		release();
		unsubscribe();

		expect(useArticleTabsStore.getState().active).toEqual({ "a#0": 1 });
		expect(scrollIntoView).toHaveBeenCalledTimes(1);
	});
});
