import { findTextRange } from "@components/Article/SearchHandler/logic/ArticleSearchFragmentHander";
import { buildSelectionQuote, judgeSelection } from "@components/Article/SearchHandler/logic/selectionAnchor";

const isWholeText = (text: string) =>
	!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(text);

const mount = (html: string) => {
	const article = document.createElement("article");
	article.innerHTML = html;
	document.body.append(article);
	return article;
};

const select = (from: Node, fromOffset: number, to: Node, toOffset: number) => {
	const range = document.createRange();
	range.setStart(from, fromOffset);
	range.setEnd(to, toOffset);
	return range;
};

const selectText = (article: HTMLElement, text: string, nth = 1) => {
	const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
	let seen = 0;
	for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
		for (let at = node.data.indexOf(text); at !== -1; at = node.data.indexOf(text, at + 1)) {
			if (++seen === nth) return select(node, at, node, at + text.length);
		}
	}
	throw new Error(`no ${text} number ${nth}`);
};

/** The way the portal finds a quote again: the quote goes in as the query of the search. */
const found = (article: HTMLElement, quote: NonNullable<ReturnType<typeof buildSelectionQuote>>) =>
	findTextRange(article, { start: quote.text, prefix: quote.before, suffix: quote.after });

afterEach(() => {
	document.body.innerHTML = "";
});

describe("buildSelectionQuote", () => {
	const TWO_PORTS =
		"<h1>Установка</h1><h2>Условия</h2><p>контейнер слушает порт 8080, поэтому</p>" +
		"<h2>Как открыть</h2><h3>Docker</h3><p>контейнер слушает порт 8080 и ждёт запросов</p>";

	test("the surroundings give the second of two equal phrases back as the second", () => {
		const article = mount(TWO_PORTS);
		const range = selectText(article, "порт 8080", 2);

		const anchor = buildSelectionQuote(article, range);
		const again = anchor && found(article, anchor);

		expect(again?.startContainer).toBe(range.startContainer);
		expect(again?.startOffset).toBe(range.startOffset);
	});

	test("keeps the letter case of the quote", () => {
		const article = mount("<p>Порт 8080 открыт.</p><p>закрыт порт 8080</p>");
		const range = selectText(article, "Порт 8080");

		const anchor = buildSelectionQuote(article, range);
		const again = anchor && found(article, anchor);

		expect(anchor?.text).toBe("Порт 8080");
		expect(again?.startContainer).toBe(range.startContainer);
	});

	test("a selection that runs over a block border is one quote that is found whole", () => {
		const article = mount(
			"<h2>Раздел</h2><p>слушает порт</p><p>8080 и ждёт</p><ul><li>первый</li><li>второй пункт</li></ul>",
		);
		const [first, second] = article.querySelectorAll("p");
		const range = select(first.firstChild, 8, second.firstChild, 4);

		const anchor = buildSelectionQuote(article, range);
		const again = anchor && found(article, anchor);

		expect(anchor?.text).toBe("порт8080");
		expect(again?.toString()).toBe(anchor?.text);
		expect(again?.startContainer).toBe(first.firstChild);
		expect(again?.endContainer).toBe(second.firstChild);
	});

	test("reads a selection whose ends are elements, as a triple click leaves it", () => {
		const article = mount("<p>первый абзац</p><p>второй абзац</p>");
		const [first, second] = article.querySelectorAll("p");

		const anchor = buildSelectionQuote(article, select(first, 0, second, 0));

		expect(anchor?.text).toBe("первый абзац");
	});

	test("drops the spaces at the edges of the selection", () => {
		const article = mount("<p>слушает   порт 8080  и ждёт</p>");

		const anchor = buildSelectionQuote(article, selectText(article, "  порт 8080  "));

		expect(anchor?.text).toBe("порт 8080");
	});

	test("takes 32 characters around the quote and no more", () => {
		const article = mount(`<p>${"а".repeat(50)}цитата${"б".repeat(50)}</p>`);

		const anchor = buildSelectionQuote(article, selectText(article, "цитата"));

		expect(anchor?.before).toBe("а".repeat(32));
		expect(anchor?.after).toBe("б".repeat(32));
	});

	test("knows a quote that sits at the very start and the very end of the text", () => {
		const article = mount("<p>начало середина конец</p>");

		const first = buildSelectionQuote(article, selectText(article, "начало"));
		const last = buildSelectionQuote(article, selectText(article, "конец"));

		expect(first?.before).toBe("");
		expect(last?.after).toBe("");
		expect(last && found(article, last)?.toString()).toBe("конец");
	});

	test("survives text that markup cuts into pieces and letters outside the Latin range", () => {
		const article = mount("<p>Настройка <strong>Сер</strong>вера: ЁЖ 😀 İİ порт</p>");
		const range = selectText(article, "Сер");
		range.setEnd(range.endContainer.parentElement.nextSibling, 4);

		const anchor = buildSelectionQuote(article, range);

		expect(anchor?.text).toBe("Сервера");
		expect(anchor && found(article, anchor)?.toString()).toBe("Сервера");
	});

	test("starts the quote at the first text of the selection when it starts on the border of an element", () => {
		const article = mount("<h2>Условия</h2><p>а</p><h2>Как открыть</h2><p>контейнер слушает порт 8080</p>");

		const anchor = buildSelectionQuote(article, select(article, 3, article, 4));

		expect(anchor?.text).toBe("контейнер слушает порт 8080");
	});

	test.each([0, 1, 2, 3])("never leaves half of a letter in the surroundings (shift %i)", (shift) => {
		const emoji = "\u{1F600}".repeat(20);
		const article = mount(
			`<h2>${"я".repeat(299 - shift)}${emoji}</h2><p>${"й".repeat(shift)}${emoji}XYZ цитата ZYX${emoji}</p>`,
		);

		const anchor = buildSelectionQuote(article, selectText(article, "цитата"));

		expect(anchor).not.toBeNull();
		for (const part of [anchor.text, anchor.before, anchor.after]) {
			expect(isWholeText(part)).toBe(true);
		}
		expect(found(article, anchor)?.toString()).toBe("цитата");
	});

	test("takes the whole letter when a selection ends inside a pair of surrogates", () => {
		const article = mount("<p>слово \u{1F600}\u{1F600} слово</p>");
		const node = article.firstChild.firstChild as Text;

		const anchor = buildSelectionQuote(article, select(node, 2, node, 7));

		expect(isWholeText(anchor.text)).toBe(true);
		expect(anchor.text).toBe("ово \u{1F600}");
	});

	test("does not count the style of an inline SVG diagram as text of the article", () => {
		const css = `.node{${"fill:red;".repeat(200)}}`;
		const article = mount(
			`<p>абзац над диаграммой</p><svg><style>${css}</style><text>подпись</text></svg><p>абзац под диаграммой</p>`,
		);
		const first = article.firstChild.firstChild as Text;
		const last = article.lastChild.firstChild as Text;
		const range = select(first, 0, last, last.length);

		const anchor = buildSelectionQuote(article, range);

		expect(judgeSelection(range)).toBe("fits");
		expect(anchor?.text).toBe("абзац над диаграммойподписьабзац под диаграммой");
	});

	test("is nothing for a selection outside the article", () => {
		const article = mount("<p>текст статьи</p>");
		const outside = document.createElement("p");
		outside.textContent = "блок комментариев";
		document.body.append(outside);

		expect(buildSelectionQuote(article, select(outside.firstChild, 0, outside.firstChild, 5))).toBeNull();
	});

	test("is nothing for a quote that is too short or too long", () => {
		const article = mount(`<p>ab</p><p>${"я".repeat(1001)}</p>`);

		expect(buildSelectionQuote(article, selectText(article, "ab"))).toBeNull();
		expect(buildSelectionQuote(article, selectText(article, "я".repeat(1001)))).toBeNull();
	});

	test("quotes two letters for a reply, which needs no anchor in the article", () => {
		const article = mount("<p>ab</p>");

		expect(buildSelectionQuote(article, selectText(article, "ab"), 1)?.text).toBe("ab");
	});

	test("takes the longest quote that is still allowed", () => {
		const article = mount(`<p>${"я".repeat(1000)}</p>`);

		expect(buildSelectionQuote(article, selectText(article, "я".repeat(1000)))?.text).toHaveLength(1000);
	});
});

describe("judgeSelection", () => {
	test.each([
		["spaces only", "  ", "short"],
		["two letters", "ab", "short"],
		["three letters", "abc", "fits"],
		["1000 letters", "я".repeat(1000), "fits"],
		["1001 letters", "я".repeat(1001), "long"],
	])("%s", (_, text, verdict) => {
		const article = mount(`<p>${text}</p>`);

		expect(judgeSelection(selectText(article, text.trim() || " "))).toBe(verdict);
	});
});
