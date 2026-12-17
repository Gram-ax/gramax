import { revealHiddenElement } from "@components/Article/revealHiddenElement";
import { articleScrollBehavior } from "@components/Layouts/CatalogLayout/ArticleLayout/smoothAnchorJumps";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { getMaterialUsageFromUrl, highlightMaterialUsageByUrl } from "@ext/materialUsages/logic/highlightMaterialUsage";
import { textSelector } from "@ext/serach/utils/svgTextExtract";
import { useTextAnchorMissStore } from "../stores/textAnchorMiss";
import { ARTICLE_SELECTOR, collectArticleText, findArticleRoot } from "./articleText";
import { findTextMatch, parseTextDirective, type TextFragmentQuery } from "./textFragment";

const FOUND_CLASS = "is-found-article-element";
const FOUND_BLOCK = "p, h1, h2, h3, h4, h5, h6, li, td, th, pre, blockquote";

const EDITOR_SELECTOR = ".tiptap.ProseMirror";
// Comment fields and other editors of the page are tiptap too: a blink rule must not reach them.
const ARTICLE_EDITOR_SELECTOR = `.article-body ${EDITOR_SELECTOR}`;
const EDITOR_BLINK_STYLE_ID = "article-highlight-fragment-style";

const EDITOR_BLINK_MS = 1500;
let editorBlink = 0;

// ProseMirror redraws its nodes and drops a class put on them, so in the editor the blink is a style rule
// that addresses the blocks by their path from the editor root.
// The rule goes by time, not by "animationend": the editor may leave the article or skip the animation, and a
// rule left behind would blink the block at the same path in the next article. Only the latest blink clears it.
const markFoundInEditor = (editorRoot: HTMLElement) => (elements: HTMLElement[]) => {
	const inEditor = elements.filter((element) => editorRoot.contains(element) && element !== editorRoot);
	markFound(elements.filter((element) => !inEditor.includes(element)));
	if (!inEditor.length) return;

	let styleEl = document.querySelector<HTMLStyleElement>(`style#${EDITOR_BLINK_STYLE_ID}`);
	if (!styleEl) {
		styleEl = document.createElement("style");
		styleEl.id = EDITOR_BLINK_STYLE_ID;
		document.head.appendChild(styleEl);
	}
	const blink = ++editorBlink;
	styleEl.textContent = inEditor
		.map(
			(element) =>
				`${ARTICLE_EDITOR_SELECTOR} > ${getCssSelectorShort(element, editorRoot)} { animation: BLINK_ANIMATION ${EDITOR_BLINK_MS}ms forwards linear; }`,
		)
		.join("\n");
	setTimeout(() => {
		if (blink === editorBlink) styleEl.textContent = "";
	}, EDITOR_BLINK_MS);
};

const markFound = (elements: HTMLElement[]) => {
	for (const element of elements) {
		element.classList.add(FOUND_CLASS);
		element.addEventListener("animationend", () => element.classList.remove(FOUND_CLASS), { once: true });
	}
};

function getHighlightFragmentFromUrl() {
	const currentUrl = new URL(document.URL);
	const highlightFragment = currentUrl.searchParams.get("highlightFragment") ?? "";
	const highlightFragmentIndex = parseInt(currentUrl.searchParams.get("highlightFragmentIndex") ?? "", 10);
	return { highlightFragment, highlightFragmentIndex };
}

function getFragmentUsageFromUrl() {
	if (typeof document === "undefined") return "";
	return new URL(document.URL).searchParams.get("fragmentUsage") ?? "";
}

export function highlightFragmentInEditorByUrl(
	api?: ApiUrlCreator,
	workspacePath?: string,
	materialUsageQuery?: string,
) {
	const { highlightFragment, highlightFragmentIndex } = getHighlightFragmentFromUrl();
	void highlightFragmentInEditor(highlightFragment, highlightFragmentIndex);
	if (api && workspacePath) void highlightMaterialUsageByUrl(api, workspacePath, materialUsageQuery);
	if (!getMaterialUsageFromUrl(materialUsageQuery)) void highlightFragmentUsage(getFragmentUsageFromUrl());
}

export async function highlightFragmentInEditor(highlightFragment: string, highlightFragmentIndex: number) {
	await waitRenderedElements();
	const articleContentWrapper = document.querySelector<HTMLElement>(ARTICLE_EDITOR_SELECTOR);
	if (!articleContentWrapper) return;

	highlightSearchFragment(
		highlightFragment,
		highlightFragmentIndex,
		articleContentWrapper,
		markFoundInEditor(articleContentWrapper),
		(foundEl) => {
			if (foundEl.tagName === "PRE")
				//Avoid important background for .child-wrapper in editor
				return { overrode: true, overrideEl: foundEl.querySelector(".child-wrapper > div") };
			return { overrode: false };
		},
		(contentEl, count) => {
			// Step titles are inputs too, and only one step is shown: the index has every title, the DOM text none.
			if (contentEl.classList.contains("react-renderer") && contentEl.classList.contains("node-scenario")) {
				let substringCount = 0;
				let elWithContentFound: HTMLElement | undefined;
				for (const title of contentEl.querySelectorAll<HTMLInputElement>("input.scenario-step-title")) {
					const titleCount = findSubstringCountForSearchFragment(title.value, highlightFragment);
					if (!elWithContentFound && count + substringCount + titleCount > highlightFragmentIndex)
						elWithContentFound = title;
					substringCount += titleCount;
				}
				return { substringCount, elWithContentFound };
			}
			// Solution for highlighting the note title.
			// Note title is a `<note-title>` contentEditable node. Search in findElementToHighlight does not cover these cases (because it searches by `textContent`).
			// This solution is not perfect because it does not consider cases when the note is child of another block. For example, in a list or table.
			if (contentEl.classList.contains("react-renderer") && contentEl.classList.contains("node-note")) {
				const titleHeader = contentEl.querySelector<HTMLElement>(".admonition .note-title");
				const titleHeaderValue = titleHeader?.textContent ?? "";
				const substringCount = findSubstringCountForSearchFragment(titleHeaderValue, highlightFragment);
				return { substringCount, elWithContentFound: titleHeader };
			}
			if (
				contentEl.classList.contains("react-renderer") &&
				(contentEl.classList.contains("node-diagrams") || contentEl.classList.contains("node-drawio"))
			) {
				const diagramTitle = contentEl.querySelector<HTMLTextAreaElement>("textarea.resource-caption");
				const titleText = diagramTitle?.value ?? "";
				const substringCount = findSubstringCountForSearchFragment(titleText, highlightFragment);
				return { substringCount, elWithContentFound: diagramTitle };
			}
		},
	);
}

export function highlightAllFragmentsInDocportalByUrl(
	articlePath: string,
	api?: ApiUrlCreator,
	workspacePath?: string,
	materialUsageQuery?: string,
) {
	void highlightFragmentInDocportalByUrl();
	void highlightTextFragmentInDocportalByUrl(articlePath);
	if (api && workspacePath) void highlightMaterialUsageByUrl(api, workspacePath, materialUsageQuery);
	if (!getMaterialUsageFromUrl(materialUsageQuery)) void highlightFragmentUsage(getFragmentUsageFromUrl());
}

export async function highlightFragmentUsage(fragmentId: string) {
	if (typeof document === "undefined") return;
	if (!fragmentId) return;

	await waitRenderedElements();

	const usage = Array.from(document.querySelectorAll<HTMLElement>("[data-fragment-id], [data-fragment-link]")).find(
		(element) => element.dataset.fragmentId === fragmentId || element.dataset.fragmentLink === fragmentId,
	);
	if (!usage) return;

	highlightElements([usage], markFound);
	scrollToElement(usage);
}

export async function highlightFragmentInDocportalByUrl() {
	if (typeof document === "undefined") return;
	await waitRenderedElements();

	const { highlightFragment, highlightFragmentIndex } = getHighlightFragmentFromUrl();
	highlightFragmentInDocportal(highlightFragment, highlightFragmentIndex);
}

export function highlightFragmentInDocportal(highlightFragment: string, highlightFragmentIndex: number) {
	highlightSearchFragment(
		highlightFragment,
		highlightFragmentIndex,
		document.querySelector(ARTICLE_SELECTOR),
		markFound,
		(foundEl) => {
			if (foundEl.tagName === "PRE")
				return { overrode: true, overrideEl: foundEl.querySelector(".child-wrapper") };
			return { overrode: false };
		},
	);
}

// highlightedUrl — skips re-running on re-renders of the same page.
// activeRunId   — cancels a stale run when the page changes while it waits.
const FRAGMENT_DIRECTIVE = ":~:";
const LATE_CONTENT_WAIT_MS = 1000;
const CONTENT_SETTLE_MS = 100;
let activeRunId = 0;
let highlightedUrl: string | null = null;

export async function highlightTextFragmentInDocportalByUrl(articlePath: string) {
	if (typeof document === "undefined") return;

	const parsed = parseNavTextFragment();

	if (!parsed) {
		activeRunId++;
		highlightedUrl = null;
		return;
	}

	if (highlightedUrl === parsed.url) return;

	const runId = ++activeRunId;
	highlightedUrl = parsed.url;

	await waitRenderedElements();
	if (runId !== activeRunId) return;

	const article = document.querySelector<HTMLElement>(ARTICLE_SELECTOR);
	if (!article) {
		highlightedUrl = null; // allow retry on next render
		return;
	}

	await waitForArticleToSettle(article);
	if (runId !== activeRunId || !article.isConnected) return;

	let range = findTextRange(article, parsed.query);
	if (!range && !hasCollapsedContent(article)) {
		await waitForContentToArrive(article);
		if (runId !== activeRunId || !article.isConnected) return;
		range = findTextRange(article, parsed.query);
	}

	if (range) {
		showRange(range);
		return;
	}

	// A collapsed block hides its text from the DOM, so the search proves nothing there.
	if (!hasCollapsedContent(article)) useTextAnchorMissStore.getState().setMissedPath(articlePath);
}

export function revealTextFragment(query: TextFragmentQuery, articlePath: string) {
	const article = findArticleRoot();
	if (!article) return;

	const range = findTextRange(article, query);
	if (range) {
		useTextAnchorMissStore.getState().setMissedPath(null);
		showRange(range);
		return;
	}

	if (hasCollapsedContent(article)) return;
	useTextAnchorMissStore.getState().setMissedPath(articlePath);
	scrollToTop();
}

// The way a search hit is shown: the block that holds the text blinks, and the article scrolls to it.
const showRange = (range: Range) => {
	const holder = range.startContainer.parentElement;
	if (!holder) return;
	const block = holder.closest<HTMLElement>(FOUND_BLOCK) ?? holder;
	const editorRoot = holder.closest<HTMLElement>(EDITOR_SELECTOR);
	highlightElements([block, ...revealHiddenElement(holder)], editorRoot ? markFoundInEditor(editorRoot) : markFound);
	requestAnimationFrame(() => scrollToElement(block));
};

const hasCollapsedContent = (article: HTMLElement) => !!article.querySelector('[data-collapsed="true"]');

// Views, OpenAPI and diagrams bring their text after the article is rendered: wait for the next wave of changes.
export function waitForContentToArrive(article: HTMLElement, timeout = LATE_CONTENT_WAIT_MS) {
	return new Promise<void>((resolve) => {
		let settle: ReturnType<typeof setTimeout>;
		const finish = () => {
			clearTimeout(settle);
			clearTimeout(limit);
			observer.disconnect();
			resolve();
		};
		const observer = new MutationObserver(() => {
			clearTimeout(settle);
			settle = setTimeout(finish, CONTENT_SETTLE_MS);
		});
		const limit = setTimeout(finish, timeout);
		observer.observe(article, { childList: true, subtree: true, characterData: true });
	});
}

// window.location.hash strips :~: entirely — full URL only available in performance.navigation[0].name.
function parseNavTextFragment(): { url: string; query: TextFragmentQuery } | null {
	const navUrl = (performance.getEntriesByType("navigation") as PerformanceNavigationTiming[])[0]?.name ?? "";

	const directiveStart = navUrl.indexOf(FRAGMENT_DIRECTIVE);
	if (directiveStart === -1) return null;

	try {
		const nav = new URL(navUrl, document.baseURI);
		const cur = new URL(document.URL);
		if (nav.origin !== cur.origin || nav.pathname !== cur.pathname || nav.search !== cur.search) return null;
	} catch {
		return null;
	}

	const query = parseFragmentDirective(navUrl.slice(directiveStart));
	return query ? { url: navUrl, query } : null;
}

function parseFragmentDirective(directive: string): TextFragmentQuery | null {
	const textParam = directive
		.slice(FRAGMENT_DIRECTIVE.length)
		.split("#")[0]
		.split("&")
		.find((p) => p.startsWith("text="))
		?.slice(5);
	return textParam ? parseTextDirective(textParam) : null;
}

export function findTextRange(root: HTMLElement, query: TextFragmentQuery): Range | null {
	const { text, nodes, starts } = collectArticleText(root);
	const match = findTextMatch(text, query);
	if (!match) return null;

	const charPosToNodeOffset = (charPos: number) => {
		let nodeIndex = starts.length - 1;
		while (nodeIndex > 0 && starts[nodeIndex] > charPos) nodeIndex--;
		return { node: nodes[nodeIndex], offset: charPos - starts[nodeIndex] };
	};

	const start = charPosToNodeOffset(match.start);
	const end = charPosToNodeOffset(match.end);
	const range = document.createRange();
	range.setStart(start.node, start.offset);
	range.setEnd(end.node, end.offset);
	return range;
}

async function waitForArticleToSettle(article: HTMLElement) {
	const pendingImgs = [...article.querySelectorAll<HTMLImageElement>("img")].filter((img) => !img.complete);
	if (pendingImgs.length) {
		await Promise.race([
			Promise.all(
				pendingImgs.map(
					(img) =>
						new Promise<void>((resolve) => {
							img.addEventListener("load", () => resolve(), { once: true });
							img.addEventListener("error", () => resolve(), { once: true });
						}),
				),
			),
			new Promise((resolve) => setTimeout(resolve, 2000)),
		]);
	}

	// Wait for layout shifts to stop after images load (debounced ResizeObserver).
	await new Promise<void>((resolve) => {
		let debounce: ReturnType<typeof setTimeout>;
		const finish = () => {
			clearTimeout(debounce);
			observer.disconnect();
			resolve();
		};
		const observer = new ResizeObserver(() => {
			clearTimeout(debounce);
			debounce = setTimeout(finish, 100);
		});
		observer.observe(article);
		debounce = setTimeout(finish, 100);
		setTimeout(finish, 1000);
	});
}

function getScrollContainer() {
	return document.querySelector<HTMLElement>('[data-testid="article-scroll-container"]');
}

function scrollToTop() {
	const scrollContainer = getScrollContainer();
	if (scrollContainer) scrollContainer.scrollTop = 0;
	else window.scrollTo({ top: 0 });
}

export function scrollToElement(element: HTMLElement) {
	const scrollContainer = getScrollContainer();
	const behavior = articleScrollBehavior();
	if (!scrollContainer) {
		element.scrollIntoView({ block: "center", behavior });
		return;
	}

	const elementRect = element.getBoundingClientRect();
	const containerRect = scrollContainer.getBoundingClientRect();
	const nextScrollTop =
		scrollContainer.scrollTop +
		elementRect.top -
		containerRect.top -
		scrollContainer.clientHeight / 2 +
		elementRect.height / 2;

	if (scrollContainer.scrollTop !== nextScrollTop) scrollContainer.scrollTo({ top: nextScrollTop, behavior });
}

function highlightSearchFragment(
	highlightFragment: string,
	highlightFragmentIndex: number,
	articleContentWrapper: Element,
	setAnimation: (el: HTMLElement[]) => void,
	overrideHighlightElement: OverrideHighlightElement,
	elementPreHandle?: ElementPreHandle,
) {
	if (highlightFragment && !Number.isNaN(highlightFragmentIndex)) {
		const foundEl = findElementToHighlight(
			highlightFragment,
			highlightFragmentIndex,
			articleContentWrapper,
			overrideHighlightElement,
			elementPreHandle,
		);

		if (foundEl) {
			const additionalElementsToHighlight = revealHiddenElement(foundEl);

			highlightElements([foundEl, ...additionalElementsToHighlight], setAnimation);

			// A handler may have expanded a collapsed note or switched a tab: React lays it out after this tick.
			requestAnimationFrame(() => scrollToElement(foundEl));
		}
	}
}

type OverrideHighlightElement = (
	foundEl: HTMLElement,
) => { overrode: true; overrideEl: HTMLElement } | { overrode: false };

type ElementPreHandle = (
	contentEl: HTMLElement,
	/** Occurrences before `contentEl`. */
	count: number,
) => { substringCount: number; elWithContentFound?: HTMLElement } | undefined;

function findElementToHighlight(
	highlightFragment: string,
	highlightFragmentIndex: number,
	articleContentWrapper: Element,
	overrideHighlightElement: OverrideHighlightElement,
	elementPreHandle?: ElementPreHandle,
) {
	const elementText = buildElementTextIndex(articleContentWrapper);
	const findElementWithFragmentRecursively = (
		contentEls: HTMLCollectionOf<HTMLElement>,
		startCount: number,
	): HTMLElement | undefined => {
		const tagNamesToDontSearchInside = ["p", "h1", "h2", "h3", "h4", "h5", "h6"];
		let count = startCount;

		for (const contentEl of contentEls) {
			const tagName = contentEl.tagName.toLowerCase();
			const elementPreHandleResult = elementPreHandle?.(contentEl, count);
			if (elementPreHandleResult) {
				const { substringCount, elWithContentFound: foundEl } = elementPreHandleResult;
				if (count + substringCount - 1 >= highlightFragmentIndex) {
					return foundEl;
				}
				count += substringCount;
			}

			let textContent: string | undefined;
			if (tagName === "svg") {
				// svg text nodes are not included in innerText
				textContent = Array.from(contentEl.querySelectorAll(textSelector))
					.map((text) => text.textContent ?? "")
					.join("\n");
			} else {
				textContent = elementText.get(contentEl) ?? "";
			}

			const substringCount = findSubstringCountForSearchFragment(textContent, highlightFragment);

			if (count + substringCount - 1 >= highlightFragmentIndex) {
				let foundEl = contentEl;

				const overrideResult = overrideHighlightElement(foundEl);

				if (overrideResult.overrode) foundEl = overrideResult.overrideEl;
				else if (tagName === "svg")
					// svg parent needed so the whole diagram can be highlighted
					foundEl = foundEl.parentElement?.parentElement ?? foundEl.parentElement ?? foundEl;
				else if (!tagNamesToDontSearchInside.includes(tagName) && contentEl.children.length > 0)
					foundEl = findElementWithFragmentRecursively(
						contentEl.children as HTMLCollectionOf<HTMLElement>,
						count,
					);
				return foundEl;
			}

			count += substringCount;
		}

		return undefined;
	};

	const contentEls = articleContentWrapper?.children as HTMLCollectionOf<HTMLElement> | undefined;
	return contentEls ? findElementWithFragmentRecursively(contentEls, 0) : undefined;
}

const blockTextElements = new Set([
	"ADDRESS",
	"ARTICLE",
	"ASIDE",
	"BLOCKQUOTE",
	"DIV",
	"DL",
	"FIELDSET",
	"FIGCAPTION",
	"FIGURE",
	"FOOTER",
	"FORM",
	"H1",
	"H2",
	"H3",
	"H4",
	"H5",
	"H6",
	"HEADER",
	"HR",
	"LI",
	"MAIN",
	"NAV",
	"OL",
	"P",
	"PRE",
	"SECTION",
	"TABLE",
	"UL",
]);
const skippedTextElements = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG"]);

export function buildElementTextIndex(root: Element) {
	const elementText = new WeakMap<Element, string>();
	const visit = (element: Element): string => {
		if (skippedTextElements.has(element.tagName.toUpperCase())) return "";
		// Interface around the content, such as a scenario's path and answers: the index does not have its text.
		if (element.hasAttribute("data-search-ignore")) return "";

		let text = "";
		for (const child of element.childNodes) {
			if (child.nodeType === Node.TEXT_NODE) text += child.nodeValue ?? "";
			else if (child.nodeType === Node.ELEMENT_NODE) {
				const childElement = child as Element;
				const childTagName = childElement.tagName.toUpperCase();
				if (childTagName === "BR") {
					text += "\n";
					continue;
				}
				const childText = visit(childElement);
				text += blockTextElements.has(childTagName) ? `\n${childText}\n` : childText;
			}
		}
		elementText.set(element, text);
		return text;
	};

	visit(root);
	return elementText;
}

function findSubstringCountForSearchFragment(str: string, substr: string) {
	if (!str) return 0;
	const escapedSubstr = substr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const matches = str.match(new RegExp(escapedSubstr, "gi"));
	return matches ? matches.length : 0;
}

function getCssSelectorShort(el: HTMLElement, rootEl: HTMLElement) {
	const path: string[] = [];
	let current = el;
	let parent = current.parentNode;

	while (parent) {
		const tag = current.tagName;

		if (current.id) path.unshift(`#${CSS.escape(current.id)}`);
		else {
			const childrenArray = Array.from(parent.children);
			const elemsWithSameTagCount = childrenArray.filter((sibling) => sibling.tagName === tag).length;
			if (elemsWithSameTagCount === 1) path.unshift(tag.toLowerCase());
			else path.unshift(`${tag.toLowerCase()}:nth-child(${1 + childrenArray.indexOf(current)})`);
		}

		if (parent === rootEl) break;

		current = parent as HTMLElement;
		parent = current.parentNode;
	}

	return path.join(" > ");
}

function highlightElements(els: HTMLElement[], setAnimation: (el: HTMLElement[]) => void) {
	let animationStarted = false;

	const tryStartAnimation = () => {
		if (!animationStarted && document.visibilityState === "visible") {
			setAnimation(els);
			animationStarted = true;
			document.removeEventListener("visibilitychange", tryStartAnimation);
		}
	};

	tryStartAnimation();

	if (!animationStarted) {
		document.addEventListener("visibilitychange", tryStartAnimation);
	}
}

export async function waitRenderedElements() {
	// waiting for elements to be rendered (diagrams for example)
	// TODO: better solution
	await new Promise((resolve) => setTimeout(resolve, 200));
}
