import "@testing-library/jest-dom";
import { revealHiddenElement } from "@components/Article/revealHiddenElement";
import { highlightFragmentInEditorByUrl } from "@components/Article/SearchHandler/logic/ArticleSearchFragmentHander";
import type { NDJsonReadStream } from "@core/utils/readNDJson";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import t from "@ext/localization/locale/translate";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { tabsSearchHighlighter } from "@ext/markdown/elements/tabs/render/logic/tabsSearchHighlighter";
import type { MaterialUsageTarget } from "@ext/serach/Searcher";
import { waitFor } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { toast } from "@ui-kit/Toast";
import { readFileSync } from "fs";
import {
	cancelMaterialUsageHighlight,
	highlightMaterialUsage,
	materialUsagePathname,
	parseMaterialUsageTarget,
} from "./highlightMaterialUsage";

jest.mock("@components/Article/revealHiddenElement", () => ({ revealHiddenElement: jest.fn(() => []) }));
jest.mock("@core-ui/ApiServices/FetchService");
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));

const api = new ApiUrlCreator("", "docs", "docs/a.md");
const target: MaterialUsageTarget & { workspacePath: string } = {
	workspacePath: "/ws",
	material: { kind: "fragment", owner: "tools", path: "tools/fragments/shared.md" },
	selectionReference: { kind: "fragment", id: "shared", scope: "workspace", lookedUpIn: "docs" },
	consumer: { catalogName: "docs", articlePath: "docs/a.md", language: "none" },
	chain: [],
};

const occurrence = { ...target.selectionReference, scope: undefined };
const step = { material: target.material, reference: occurrence };
const marker = (source = step, text = "Usage") => {
	const node = document.createElement("span");
	Object.assign(node.dataset, {
		materialKind: source.material.kind,
		materialOwner: source.material.owner,
		materialPath: source.material.path,
		materialReferenceId: source.reference.id,
		materialReferenceLookedUpIn: source.reference.lookedUpIn,
		materialReferenceScope: source.reference.scope ?? "",
	});
	node.textContent = text;
	document.querySelector("article").append(node);
	return node;
};

const confirm = (
	current = target,
	chain = [step],
	items = true,
	terminal = "complete",
	pathname = new URL(document.URL).pathname.replace(/^\//, ""),
) => {
	const reader = {
		read: jest.fn(),
		cancel: jest.fn(async () => undefined),
		releaseLock: jest.fn(),
	} as unknown as NDJsonReadStream;
	const events = [
		{
			type: "catalog",
			items: items
				? [
						{
							article: { pathname },
							target: { ...current, chain },
						},
					]
				: [],
		},
		{ type: terminal, failedCatalogs: [] },
	];
	for (const event of events)
		jest.mocked(reader.read).mockResolvedValueOnce({
			done: false,
			value: new TextEncoder().encode(`${JSON.stringify(event)}\n`),
		});
	jest.mocked(FetchService.fetchInBackground).mockResolvedValue({
		ok: true,
		body: { getReader: () => reader },
	} as Awaited<ReturnType<typeof FetchService.fetchInBackground>>);
	return reader;
};

describe("Material navigation", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		window.history.replaceState(null, "", "/docs/a");
		document.body.innerHTML =
			'<div data-testid="article-scroll-container"><div class="article-body"><article></article></div></div>';
		jest.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
		HTMLElement.prototype.scrollTo = jest.fn();
		jest.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
			width: 100,
			height: 20,
			top: 0,
			left: 0,
			bottom: 20,
			right: 100,
			x: 0,
			y: 0,
			toJSON: () => ({}),
		} as DOMRect);
	});
	afterEach(() => {
		cancelMaterialUsageHighlight();
		jest.restoreAllMocks();
		jest.useRealTimers();
	});
	test("dispatches a canonical URL target through fresh article confirmation", async () => {
		window.history.replaceState(null, "", `/?materialUsage=${encodeURIComponent(JSON.stringify(target))}`);
		document.body.innerHTML = '<div class="article-body"><div class="tiptap ProseMirror"><p>Body</p></div></div>';
		jest.mocked(FetchService.fetchInBackground).mockResolvedValue({ ok: false, status: 403 } as Awaited<
			ReturnType<typeof FetchService.fetchInBackground>
		>);
		highlightFragmentInEditorByUrl(api, "/ws");
		await waitFor(() => expect(FetchService.fetchInBackground).toHaveBeenCalled());
		const request = JSON.parse(jest.mocked(FetchService.fetchInBackground).mock.calls[0][1] as string);
		expect(request.coverage).toEqual({ type: "article", ...target.consumer });
		expect(request.material).toEqual(target.material);
		expect(request.selectionReference).toEqual(target.selectionReference);
	});

	test("keeps scoped %2F material paths intact when router.query was double-decoded by wouter", async () => {
		const scopedTarget: MaterialUsageTarget & { workspacePath: string } = {
			...target,
			material: {
				kind: "template",
				owner: "tools:refs%2Fremotes%2Forigin%2Fmaster",
				path: ".workspace/tools:refs%2Fremotes%2Forigin%2Fmaster/templates/usage-template-5.md",
			},
			selectionReference: {
				kind: "template",
				id: "usage-template-5",
				scope: "workspace",
				lookedUpIn: "docs",
			},
		};
		const encoded = encodeURIComponent(JSON.stringify(scopedTarget));
		window.history.replaceState(null, "", `/docs/a?materialUsage=${encoded}`);
		// wouter's useSearch() calls decodeURI() before URLSearchParams, turning %252F into / in router.query.
		const doubleDecoded = new URLSearchParams(decodeURI(`materialUsage=${encoded}`)).get("materialUsage");
		expect(JSON.parse(doubleDecoded).material.path).toContain("refs/remotes/origin/master");
		jest.mocked(FetchService.fetchInBackground).mockResolvedValue({ ok: false, status: 403 } as Awaited<
			ReturnType<typeof FetchService.fetchInBackground>
		>);
		highlightFragmentInEditorByUrl(api, "/ws", doubleDecoded);
		await waitFor(() => expect(FetchService.fetchInBackground).toHaveBeenCalled());
		const request = JSON.parse(jest.mocked(FetchService.fetchInBackground).mock.calls[0][1] as string);
		expect(request.material).toEqual(scopedTarget.material);
	});

	test("shows fallback toast on refusal responses and skips duplicate fallback on unexpected command failures", async () => {
		jest.mocked(FetchService.fetchInBackground).mockResolvedValueOnce({ ok: false, status: 403 } as Awaited<
			ReturnType<typeof FetchService.fetchInBackground>
		>);
		await highlightMaterialUsage(target, api, "/ws");
		expect(toast).toHaveBeenCalledWith(t("material-usages.highlight-fallback"));

		jest.mocked(toast).mockClear();
		jest.mocked(FetchService.fetchInBackground).mockResolvedValueOnce({ ok: false, status: 500 } as Awaited<
			ReturnType<typeof FetchService.fetchInBackground>
		>);
		await highlightMaterialUsage(target, api, "/ws");
		expect(toast).not.toHaveBeenCalled();
	});

	test("keeps saved fragmentUsage links compatible with the URL dispatcher", async () => {
		const node = marker();
		node.dataset.fragmentId = "legacy";
		window.history.replaceState(null, "", "/docs/a?fragmentUsage=legacy");
		highlightFragmentInEditorByUrl();
		await waitFor(() => expect(node).toHaveClass("is-found-article-element"));
		node.dispatchEvent(new Event("animationend"));
		expect(node).not.toHaveClass("is-found-article-element");
		expect(FetchService.fetchInBackground).not.toHaveBeenCalled();
	});

	test("highlights the first source-confirmed unscoped occurrence and reveals its containers", async () => {
		const other = marker({ ...step, material: { ...step.material, owner: "local" } });
		const first = marker();
		const second = marker();
		const reader = confirm();
		await highlightMaterialUsage(target, api, "/ws");
		expect(first).toHaveAttribute("data-material-usage-highlight", "true");
		expect(other).not.toHaveAttribute("data-material-usage-highlight");
		expect(second).not.toHaveAttribute("data-material-usage-highlight");
		expect(revealHiddenElement).toHaveBeenCalledWith(first);
		expect(FetchService.fetchInBackground).toHaveBeenCalledTimes(1);
		expect(FetchService.fetch).not.toHaveBeenCalled();
		expect(reader.cancel).toHaveBeenCalledTimes(1);
		expect(reader.releaseLock).toHaveBeenCalledTimes(1);
	});

	test("uses fresh nested owner evidence and the nearest confirmed outer marker", async () => {
		const outer = {
			material: { ...target.material, path: "tools/fragments/outer.md" },
			reference: { ...occurrence, id: "outer" },
		};
		const inner = { ...step, reference: { ...occurrence, lookedUpIn: "tools" } };
		const node = marker(outer);
		confirm(target, [outer, inner]);
		await highlightMaterialUsage(target, api, "/ws");
		expect(node).toHaveAttribute("data-material-usage-highlight", "true");
		expect(toast).not.toHaveBeenCalled();
	});

	test("highlights a nested-owner occurrence reached through a template", async () => {
		const nested = { ...step, reference: { ...occurrence, lookedUpIn: "tools" } };
		const node = marker(nested);
		const template = {
			material: { kind: "template" as const, owner: "tools", path: "tools/templates/page.md" },
			reference: { kind: "template" as const, id: "page", lookedUpIn: "docs", scope: "workspace" },
		};
		confirm(target, [template, nested]);
		await highlightMaterialUsage(target, api, "/ws");
		expect(node).toHaveAttribute("data-material-usage-highlight", "true");
	});

	test("falls back to the visible outer fragment when the inner marker has no layout or is hidden", async () => {
		const outer = {
			material: { ...target.material, path: "tools/fragments/outer.md" },
			reference: { ...occurrence, id: "outer" },
		};
		const outerNode = marker(outer);
		const inner = marker();
		inner.style.visibility = "hidden";
		confirm(target, [outer, step]);
		await highlightMaterialUsage(target, api, "/ws");
		expect(outerNode).toHaveAttribute("data-material-usage-highlight", "true");
		expect(inner).not.toHaveAttribute("data-material-usage-highlight");
	});

	test.each(["owner", "path", "kind"])("rejects another material %s despite an equal authored id", async (field) => {
		const node = marker({
			...step,
			material: { ...step.material, [field]: field === "kind" ? "template" : "other" },
		});
		confirm();
		await highlightMaterialUsage(target, api, "/ws");
		expect(node).not.toHaveAttribute("data-material-usage-highlight");
		expect(toast).toHaveBeenCalled();
	});

	test("falls back when the source dependency disappears after selection", async () => {
		const node = marker();
		confirm(target, [], false);
		await highlightMaterialUsage(target, api, "/ws");
		expect(node).not.toHaveAttribute("data-material-usage-highlight");
		expect(toast).toHaveBeenCalledWith(t("material-usages.highlight-fallback"));
	});

	test("uses the article-start fallback after an incomplete freshness proof", async () => {
		const node = marker();
		confirm(target, [step], true, "partial");
		await highlightMaterialUsage(target, api, "/ws");
		expect(node).not.toHaveAttribute("data-material-usage-highlight");
		expect(toast).toHaveBeenCalledWith(t("material-usages.highlight-fallback"));
	});

	test("matches confirmed article pathname when app runs under a non-empty basePath", async () => {
		window.history.replaceState(null, "", "/gramax/docs/a");
		const node = marker();
		confirm(target, [step], true, "complete", "docs/a");
		const baseApi = new ApiUrlCreator("/gramax", "docs", "docs/a.md");
		await highlightMaterialUsage(target, baseApi, "/ws");
		expect(node).toHaveAttribute("data-material-usage-highlight", "true");
		expect(toast).not.toHaveBeenCalled();
	});

	test("keeps catalog pathname intact when basePath matches catalog name", async () => {
		window.history.replaceState(null, "", "/docs/docs/a");
		const node = marker();
		confirm(target, [step], true, "complete", "docs/a");
		const baseApi = new ApiUrlCreator("/docs", "docs", "docs/a.md");
		await highlightMaterialUsage(target, baseApi, "/ws");
		expect(node).toHaveAttribute("data-material-usage-highlight", "true");
		expect(toast).not.toHaveBeenCalled();
	});

	test("reacts immediately to in-place material attribute updates without waiting for timeout", async () => {
		jest.useFakeTimers();
		const node = marker({
			...step,
			material: { ...step.material, path: "tools/fragments/old.md" },
		});
		confirm();
		const pending = highlightMaterialUsage(target, api, "/ws");
		await jest.advanceTimersByTimeAsync(10);
		expect(node).not.toHaveAttribute("data-material-usage-highlight");
		node.dataset.materialPath = step.material.path;
		await jest.advanceTimersByTimeAsync(50);
		await pending;
		expect(node).toHaveAttribute("data-material-usage-highlight", "true");
		expect(toast).not.toHaveBeenCalled();
	});

	test("highlights template body after fresh confirmation and skips the editor title", async () => {
		document.querySelector("article").outerHTML =
			'<div class="tiptap ProseMirror"><p>Title</p><p></p><h2>Template heading</h2><p>Body</p><div><img src="image.png"></div></div>';
		const template = {
			...target,
			material: { ...target.material, kind: "template" as const },
			selectionReference: { ...target.selectionReference, kind: "template" as const },
		};
		confirm(template, []);
		await highlightMaterialUsage(template, api, "/ws");
		const style = document.getElementById("material-usage-highlight-style") as HTMLStyleElement;
		const selector = (style.sheet.cssRules[0] as CSSStyleRule).selectorText;
		const root = document.querySelector(".ProseMirror");
		expect(root.children[0].matches(selector)).toBe(false);
		for (const block of Array.from(root.children).slice(1)) expect(block.matches(selector)).toBe(true);
	});

	test("highlights every rendered template block and clears them together", async () => {
		const root = document.querySelector("article");
		root.innerHTML =
			'<h1 class="article-title">Title</h1><h2>Template heading</h2><p>Body</p><p></p><div><img src="image.png"></div><div class="mat-under-article" data-testid="article-bottom"></div>';
		const template = {
			...target,
			material: { ...target.material, kind: "template" as const },
			selectionReference: { ...target.selectionReference, kind: "template" as const },
		};
		confirm(template, []);
		await highlightMaterialUsage(template, api, "/ws");
		expect(root.children[0]).not.toHaveAttribute("data-material-usage-highlight");
		for (const block of Array.from(root.children).slice(1, -1))
			expect(block).toHaveAttribute("data-material-usage-highlight", "true");
		expect(root.lastElementChild).not.toHaveAttribute("data-material-usage-highlight");
		cancelMaterialUsageHighlight();
		for (const block of root.children) expect(block).not.toHaveAttribute("data-material-usage-highlight");
	});

	test("uses one compact selector for every block of a large template", async () => {
		const blocks = Array.from({ length: 1000 }, (_, index) => `<p>Body ${index}</p>`).join("");
		document.querySelector("article").outerHTML =
			`<div class="tiptap ProseMirror"><p>Title</p><div><h1 class="article-title">Nested title</h1></div>${blocks}<div class="mat-under-article" data-testid="article-bottom"></div></div>`;
		const template = {
			...target,
			material: { ...target.material, kind: "template" as const },
			selectionReference: { ...target.selectionReference, kind: "template" as const },
		};
		confirm(template, []);
		await highlightMaterialUsage(template, api, "/ws");
		const style = document.getElementById("material-usage-highlight-style") as HTMLStyleElement;
		const selector = (style.sheet.cssRules[0] as CSSStyleRule).selectorText;
		expect(selector.includes(",")).toBe(false);
		expect(selector.length).toBeLessThan(200);
		const root = document.querySelector(".ProseMirror");
		expect(root.children[0].matches(selector)).toBe(false);
		expect(root.children[1].matches(selector)).toBe(false);
		expect(root.lastElementChild.matches(selector)).toBe(false);
		for (const block of Array.from(root.children).slice(2, -1)) expect(block.matches(selector)).toBe(true);
	});

	test("keeps the template body highlight through a real editor mutation observer", async () => {
		const mount = document.createElement("div");
		document.querySelector(".article-body").replaceChildren(mount);
		const originalElementFromPoint = document.elementFromPoint;
		document.elementFromPoint = () => null;
		const editor = new Editor({
			element: mount,
			extensions: [Document, Text, Paragraph],
			content: "<p>Title</p><p>Body</p><p>More body</p>",
		});
		const root = editor.view.dom;
		const body = root.children[1];
		const template = {
			...target,
			material: { ...target.material, kind: "template" as const },
			selectionReference: { ...target.selectionReference, kind: "template" as const },
		};
		confirm(template, []);
		try {
			await highlightMaterialUsage(template, api, "/ws");
			await Promise.resolve();
			expect(root.children[1]).toBe(body);
			const style = document.getElementById("material-usage-highlight-style") as HTMLStyleElement;
			expect(style).not.toBeNull();
			const selector = (style.sheet.cssRules[0] as CSSStyleRule).selectorText;
			expect(body.matches(selector)).toBe(true);
			expect(root.children[2].matches(selector)).toBe(true);
			expect(root.children[0].matches(selector)).toBe(false);
			cancelMaterialUsageHighlight();
			expect(style.isConnected).toBe(false);
			expect(root).not.toHaveClass("material-usage-editor");
		} finally {
			editor.destroy();
			document.elementFromPoint = originalElementFromPoint;
		}
	});

	test("highlights a media-only template without the empty-body fallback", async () => {
		document.querySelector("article").innerHTML = "<hr>";
		const template = {
			...target,
			material: { ...target.material, kind: "template" as const },
			selectionReference: { ...target.selectionReference, kind: "template" as const },
		};
		confirm(template, []);
		await highlightMaterialUsage(template, api, "/ws");
		expect(document.querySelector("hr")).toHaveAttribute("data-material-usage-highlight", "true");
		expect(toast).not.toHaveBeenCalled();
	});

	test("shows the empty template fallback without highlighting the title", async () => {
		document.querySelector("article").outerHTML = '<div class="tiptap ProseMirror"><p>Title</p><p></p></div>';
		const template = {
			...target,
			material: { ...target.material, kind: "template" as const },
			selectionReference: { ...target.selectionReference, kind: "template" as const },
		};
		confirm(template, []);
		await highlightMaterialUsage(template, api, "/ws");
		expect(document.querySelector("[data-material-usage-highlight]")).toBeNull();
		expect(toast).toHaveBeenCalledWith(t("material-usages.empty-template-fallback"));
	});

	test("cancels confirmation after navigation without scrolling or highlighting the new article", async () => {
		const node = marker();
		confirm();
		const pending = highlightMaterialUsage(target, api, "/ws");
		window.history.replaceState(null, "", "/docs/other");
		await pending;
		expect(node).not.toHaveAttribute("data-material-usage-highlight");
		expect(toast).not.toHaveBeenCalled();
	});

	test("rejects targets from a different workspace before issuing a request", async () => {
		await highlightMaterialUsage(target, api, "/other");
		expect(FetchService.fetchInBackground).not.toHaveBeenCalled();
	});

	test("rejects fresh results for a different article language", async () => {
		const node = marker();
		confirm({
			...target,
			consumer: { ...target.consumer, language: "en" as MaterialUsageTarget["consumer"]["language"] },
		});
		await highlightMaterialUsage(target, api, "/ws");
		expect(node).not.toHaveAttribute("data-material-usage-highlight");
		expect(toast).toHaveBeenCalled();
	});

	test("validates URL shape and preserves Unicode and independent lookup scopes", () => {
		const special = { ...target, material: { ...target.material, path: "tools/Юникод # ? & %.md" } };
		const url = new URL("https://app.test");
		url.searchParams.set("materialUsage", JSON.stringify(special));
		expect(parseMaterialUsageTarget(url.searchParams.get("materialUsage"))).toEqual(special);
		expect(parseMaterialUsageTarget("null")).toBeUndefined();
		expect(parseMaterialUsageTarget("{")).toBeUndefined();
		expect(parseMaterialUsageTarget(JSON.stringify({ ...target, consumer: null }))).toBeUndefined();
		expect(materialUsagePathname("docs/Статья с пробелами%23%3F%26%25")).toBe(
			materialUsagePathname(
				"/docs/%D0%A1%D1%82%D0%B0%D1%82%D1%8C%D1%8F%20%D1%81%20%D0%BF%D1%80%D0%BE%D0%B1%D0%B5%D0%BB%D0%B0%D0%BC%D0%B8%23%3F%26%25",
			),
		);
		expect(materialUsagePathname("/gramax/docs/a/", "/gramax")).toBe("/docs/a");
	});

	test("reveals every enclosing inactive tab using scoped data-tab-index selectors", () => {
		document.querySelector("article").innerHTML =
			'<div data-component="tabs"><div class="switch"><div class="case" data-tab-index="2"><button>Outer</button></div></div><div class="tab c-2" data-tab-index="2"><div data-component="tabs"><div class="switch"><div class="case" data-tab-index="1"><button>Inner</button></div></div><div class="tab c-1" data-tab-index="1"><span>Usage</span></div></div></div></div>';
		const buttons = Array.from(document.querySelectorAll("button"));
		const clicks = buttons.map((button) => {
			const clicked = jest.fn();
			button.addEventListener("click", clicked);
			return clicked;
		});
		tabsSearchHighlighter(document.querySelector("span"));
		for (const clicked of clicks) expect(clicked).toHaveBeenCalledTimes(1);
	});

	test("does not click an inner tab when an outer single-case tabs container hides its switch", () => {
		document.querySelector("article").innerHTML =
			'<div data-component="tabs"><div class="tab c-0" data-tab-index="0"><div data-component="tabs"><div class="switch"><div class="case" data-tab-index="0"><button>Inner</button></div></div><div class="tab c-0" data-tab-index="0"><span>Usage</span></div></div></div></div>';
		const button = document.querySelector("button");
		const clicked = jest.fn();
		button.addEventListener("click", clicked);
		tabsSearchHighlighter(document.querySelector("span"));
		expect(clicked).toHaveBeenCalledTimes(1);
	});

	test("keeps malicious consumer coverage fields outside the article request", async () => {
		confirm();
		const modified = parseMaterialUsageTarget(
			JSON.stringify({ ...target, consumer: { ...target.consumer, type: "workspace" } }),
		);
		await highlightMaterialUsage(modified, api, "/ws");
		const request = JSON.parse(jest.mocked(FetchService.fetchInBackground).mock.calls[0][1] as string);
		expect(request.coverage).toEqual({ type: "article", ...target.consumer });
	});

	test("uses a static search background for reduced motion", () => {
		const styles = readFileSync("core/styles/global.css", "utf8");
		const rule = styles.match(
			/@media\s*\(prefers-reduced-motion: reduce\)\s*\{\s*\[data-material-usage-highlight="true"\]\s*\{([^}]+)/,
		)?.[1];
		expect(rule).toContain("animation: none;");
		expect(rule).toContain("background-color: var(--search-fragment-highlight-bg);");
	});

	test("restarts the full 1.5 second highlight and clears its attribute and listeners", async () => {
		jest.useFakeTimers();
		const node = marker();
		const removeListener = jest.spyOn(document, "removeEventListener");
		confirm();
		const first = highlightMaterialUsage(target, api, "/ws");
		await jest.advanceTimersByTimeAsync(100);
		await first;
		expect(node).toHaveAttribute("data-material-usage-highlight", "true");
		await jest.advanceTimersByTimeAsync(1000);
		confirm();
		const second = highlightMaterialUsage(target, api, "/ws");
		await jest.advanceTimersByTimeAsync(100);
		await second;
		await jest.advanceTimersByTimeAsync(1300);
		expect(node).toHaveAttribute("data-material-usage-highlight", "true");
		await jest.advanceTimersByTimeAsync(200);
		expect(node).not.toHaveAttribute("data-material-usage-highlight");
		expect(removeListener).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
		expect(jest.getTimerCount()).toBe(0);
	});

	test("rejects a marker whose source changes during reveal and layout", async () => {
		const node = marker();
		confirm();
		jest.mocked(revealHiddenElement).mockImplementationOnce((element) => {
			element.dataset.materialOwner = "changed";
			return [];
		});
		await highlightMaterialUsage(target, api, "/ws");
		expect(node).not.toHaveAttribute("data-material-usage-highlight");
		expect(toast).toHaveBeenCalled();
	});

	test("rejects a confirmed target moved outside the article during reveal", async () => {
		const node = marker();
		confirm();
		jest.mocked(revealHiddenElement).mockImplementationOnce((element) => {
			document.body.append(element);
			return [];
		});
		await highlightMaterialUsage(target, api, "/ws");
		expect(node).not.toHaveAttribute("data-material-usage-highlight");
		expect(toast).toHaveBeenCalled();
	});

	test("uses stable editor styling for an inline target inside a NodeView content area", async () => {
		const node = marker();
		document.querySelector("article").outerHTML =
			'<div class="tiptap ProseMirror"><div class="react-renderer"><p>Before </p></div></div>';
		document.querySelector(".ProseMirror p").append(node);
		confirm();
		await highlightMaterialUsage(target, api, "/ws");
		const style = document.getElementById("material-usage-highlight-style") as HTMLStyleElement;
		expect(style).not.toBeNull();
		expect(node.matches((style.sheet.cssRules[0] as CSSStyleRule).selectorText)).toBe(true);
		expect(node).not.toHaveAttribute("data-material-usage-highlight");
	});

	test("cleans up the hidden-document visibility listener when cancelled", async () => {
		const node = marker();
		jest.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
		const removeListener = jest.spyOn(document, "removeEventListener");
		confirm();
		await highlightMaterialUsage(target, api, "/ws");
		cancelMaterialUsageHighlight();
		document.dispatchEvent(new Event("visibilitychange"));
		expect(node).not.toHaveAttribute("data-material-usage-highlight");
		expect(removeListener).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
	});
});
