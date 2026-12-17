import { TextAnchorMissAlert } from "@components/Article/SearchHandler/components/TextAnchorMissAlert";
import {
	highlightTextFragmentInDocportalByUrl,
	revealTextFragment,
	waitForContentToArrive,
} from "@components/Article/SearchHandler/logic/ArticleSearchFragmentHander";
import { useTextAnchorMissStore } from "@components/Article/SearchHandler/stores/textAnchorMiss";
import { act, render } from "@testing-library/react";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/Alert", () => ({
	Alert: ({ children }: { children: React.ReactNode }) => <div role="alert">{children}</div>,
	AlertTitle: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
	AlertIcon: () => null,
	AlertButton: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
}));

const LINK = "http://localhost/#:~:text=%D0%BF%D0%BE%D1%80%D1%82";
const missedPath = () => useTextAnchorMissStore.getState().missedPath;
const openLink = (name: string) =>
	Object.defineProperty(performance, "getEntriesByType", {
		configurable: true,
		writable: true,
		value: () => [{ name }],
	});
const runTimers = (ms: number) =>
	act(async () => {
		await jest.advanceTimersByTimeAsync(ms);
	});
const article = (html: string) => {
	document.body.innerHTML = `<div class="article-body"><article>${html}</article></div>`;
	return document.querySelector("article");
};

beforeEach(() => {
	jest.useFakeTimers();
	Object.assign(global, {
		ResizeObserver: class {
			observe() {}
			disconnect() {}
		},
	});
	Element.prototype.scrollIntoView = jest.fn();
	Range.prototype.getBoundingClientRect = () => ({ top: 0, height: 0 }) as DOMRect;
	openLink("http://localhost/other");
	void highlightTextFragmentInDocportalByUrl("reset");
	useTextAnchorMissStore.getState().setMissedPath(null);
});
afterEach(() => jest.useRealTimers());

describe("highlightTextFragmentInDocportalByUrl", () => {
	test("raises the miss of the article after the search", async () => {
		article("<p>другой текст</p>");
		openLink(LINK);
		void highlightTextFragmentInDocportalByUrl("a");

		await runTimers(300);
		expect(missedPath()).toBeNull();
		await runTimers(1200);
		expect(missedPath()).toBe("a");
	});

	test("does not raise a miss while the text is found", async () => {
		article("<p>порт 8080</p>");
		openLink(LINK);
		void highlightTextFragmentInDocportalByUrl("a");

		await runTimers(3000);
		expect(missedPath()).toBeNull();
	});

	test("searches again once the text arrives late", async () => {
		const root = article("<p>другой текст</p>");
		openLink(LINK);
		void highlightTextFragmentInDocportalByUrl("a");
		await runTimers(300);

		root.insertAdjacentHTML("beforeend", "<p>порт 8080</p>");
		await runTimers(3000);

		expect(missedPath()).toBeNull();
	});

	test("does not take the miss of a collapsed block for the miss of the text", async () => {
		article('<div data-collapsed="true"><h5>Подробнее</h5></div>');
		openLink(LINK);
		void highlightTextFragmentInDocportalByUrl("a");

		await runTimers(3000);
		expect(missedPath()).toBeNull();
	});

	test("a run of the article the reader left raises nothing", async () => {
		article("<p>другой текст</p>");
		openLink(LINK);
		void highlightTextFragmentInDocportalByUrl("a");
		openLink("http://localhost/other");
		void highlightTextFragmentInDocportalByUrl("b");

		await runTimers(3000);
		expect(missedPath()).toBeNull();
	});

	test("a run whose article is gone raises nothing", async () => {
		article("<p>другой текст</p>");
		openLink(LINK);
		void highlightTextFragmentInDocportalByUrl("a");
		await runTimers(250);
		document.body.innerHTML = "";

		await runTimers(3000);
		expect(missedPath()).toBeNull();
	});

	test("does not write the store while another component renders", () => {
		useTextAnchorMissStore.getState().setMissedPath("a");
		const errors = jest.spyOn(console, "error").mockImplementation(() => undefined);
		openLink(LINK);
		const Probe = () => {
			void highlightTextFragmentInDocportalByUrl("b");
			return null;
		};
		const view = render(<TextAnchorMissAlert articlePath="a" />);
		view.rerender(
			<>
				<TextAnchorMissAlert articlePath="a" />
				<Probe />
			</>,
		);

		const warned = errors.mock.calls.some(([message]) => String(message).includes("Cannot update a component"));
		errors.mockRestore();
		expect(warned).toBe(false);
	});
});

describe("waitForContentToArrive", () => {
	test("gives up after the limit when nothing changes", async () => {
		const root = article("<p>a</p>");
		const done = jest.fn();
		void waitForContentToArrive(root, 1000).then(done);

		await runTimers(999);
		expect(done).not.toHaveBeenCalled();
		await runTimers(2);
		expect(done).toHaveBeenCalledTimes(1);
	});

	test("waits for the change to settle, but not past the limit", async () => {
		const root = article("<p>a</p>");
		const done = jest.fn();
		void waitForContentToArrive(root, 1000).then(done);

		await runTimers(300);
		root.append(document.createElement("p"));
		await runTimers(50);
		root.append(document.createElement("p"));
		await runTimers(90);
		expect(done).not.toHaveBeenCalled();
		await runTimers(20);
		expect(done).toHaveBeenCalledTimes(1);
	});
});

describe("revealTextFragment", () => {
	const link = { prefix: "Как открыть:", start: "порт 8080" };
	const plainLink = { start: "порт 8080" };
	const found = () => [...document.querySelectorAll(".is-found-article-element")];

	test("blinks the block the surroundings point to, the way a search hit is shown", () => {
		article("<p>раздел Условия: порт 8080</p><p>Как открыть: порт 8080</p>");

		revealTextFragment(link, "a");

		expect(found()).toEqual([document.querySelectorAll("p")[1]]);
	});

	test("lets the block go once the blink is over", () => {
		article("<p>порт 8080</p>");

		revealTextFragment(plainLink, "a");
		document.querySelector("p").dispatchEvent(new Event("animationend"));

		expect(found()).toEqual([]);
	});

	test("blinks a block of the editor by a style rule: ProseMirror redraws its nodes and drops a class", () => {
		document.body.innerHTML =
			'<div class="article-body" data-article-parent=""><div class="tiptap ProseMirror"><h2>Доступ</h2><p>порт 8080</p></div></div>';

		revealTextFragment(plainLink, "a");

		const rule = document.querySelector("style#article-highlight-fragment-style");
		expect(found()).toEqual([]);
		expect(rule?.textContent).toContain(".tiptap.ProseMirror > p {");
		expect(document.querySelector(".tiptap.ProseMirror > p")).toBe(document.querySelector("p"));

		jest.advanceTimersByTime(1500);
		expect(rule?.textContent).toBe("");
	});

	const editor = (html: string) => {
		document.body.innerHTML = `<div class="article-body" data-article-parent=""><div class="tiptap ProseMirror">${html}</div></div>`;
	};
	const blinkSelector = () => {
		const rule = document.querySelector("style#article-highlight-fragment-style")?.textContent ?? "";
		return rule.slice(0, rule.indexOf("{")).trim();
	};

	test("blinks an editor block whose id has capitals", () => {
		// jsdom has no CSS.escape; an id of letters needs no escaping.
		global.CSS = { escape: (value: string) => value } as typeof CSS;
		editor('<h2 id="MySection">порт 8080</h2><p>другой текст</p>');

		revealTextFragment(plainLink, "a");

		expect([...document.querySelectorAll(blinkSelector())]).toEqual([document.querySelector("h2")]);
	});

	test("lets the editor rule go after the blink even when the article is gone before the animation ends", () => {
		editor("<p>другой текст</p><p>порт 8080</p>");
		revealTextFragment(plainLink, "a");
		editor("<p>следующая статья</p><p>второй абзац</p>");

		jest.advanceTimersByTime(1500);

		expect(blinkSelector()).toBe("");
	});

	test("the end of an earlier blink does not cut a later one short", () => {
		editor("<p>порт 8080</p><p>раздел B: порт 8080</p>");
		revealTextFragment(plainLink, "a");
		const first = document.querySelector("p");
		jest.advanceTimersByTime(1000);
		revealTextFragment({ prefix: "раздел B:", start: "порт 8080" }, "a");

		first.dispatchEvent(new Event("animationend"));
		jest.advanceTimersByTime(600);

		expect([...document.querySelectorAll(blinkSelector())]).toEqual([document.querySelectorAll("p")[1]]);
	});

	test("blinks only the article's editor, not another editor of the page such as a comment field", () => {
		document.body.innerHTML =
			'<div class="article-body" data-article-parent=""><div class="tiptap ProseMirror"><h2>Доступ</h2><p>порт 8080</p></div></div>' +
			'<aside><div class="tiptap ProseMirror"><h2>Ответ</h2><p>комментарий</p></div></aside>';

		revealTextFragment(plainLink, "a");

		const rule = document.querySelector("style#article-highlight-fragment-style")?.textContent ?? "";
		const selector = rule.slice(0, rule.indexOf("{")).trim();
		expect([...document.querySelectorAll(selector)]).toEqual([document.querySelector(".article-body p")]);
	});

	test("scrolls to the quote and takes a miss of the article away", async () => {
		article("<p>раздел Условия: порт 8080</p><p>Как открыть: порт 8080</p>");
		useTextAnchorMissStore.getState().setMissedPath("a");

		revealTextFragment(link, "a");
		await runTimers(20);

		expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
		expect(missedPath()).toBeNull();
	});

	test("raises the miss and scrolls to the top when the text is gone", () => {
		article("<p>другой текст</p>");
		const container = document.createElement("div");
		container.dataset.testid = "article-scroll-container";
		container.scrollTop = 400;
		document.body.append(container);

		revealTextFragment(link, "a");

		expect(missedPath()).toBe("a");
		expect(found()).toEqual([]);
	});

	test("opens the note that holds the quote before it is shown", () => {
		article(
			'<div class="admonition"><div class="admonition-heading expanded"><span class="admonition-icon"></span></div><p>порт 8080</p></div>',
		);
		const opened = jest.fn();
		document.querySelector(".admonition-icon").addEventListener("click", opened);

		revealTextFragment(plainLink, "a");

		expect(opened).toHaveBeenCalledTimes(1);
		expect(found()).toContain(document.querySelector("p"));
	});

	test("turns to the tab that holds the quote before it is shown", () => {
		article(
			'<div data-component="tabs"><div class="case active"><span>Один</span></div><div class="case"><span>Два</span></div>' +
				'<div class="tab c-0">первая</div><div class="tab c-1"><p>порт 8080</p></div></div>',
		);
		const turned = jest.fn();
		document.querySelectorAll(".case")[1].addEventListener("click", turned);

		revealTextFragment(plainLink, "a");

		expect(turned).toHaveBeenCalledTimes(1);
		expect(found()).toContain(document.querySelector("p"));
	});

	test("does not take a collapsed block for a gone text", () => {
		article('<div data-collapsed="true"><h5>Подробнее</h5></div>');

		revealTextFragment(link, "a");

		expect(missedPath()).toBeNull();
	});
});
