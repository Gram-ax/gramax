import { revealHiddenElement } from "@components/Article/revealHiddenElement";
import { scrollToElement } from "@components/Article/SearchHandler/logic/ArticleSearchFragmentHander";
import { isAbortError } from "@core/utils/isAbortError";
import { readNDJson } from "@core/utils/readNDJson";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import isRefusal from "@core-ui/ApiServices/isRefusal";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import Url from "@core-ui/ApiServices/Types/Url";
import { parseLinkHref } from "@core-ui/utils/parseLinkhref";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import t from "@ext/localization/locale/translate";
import {
	type MaterialIdentity,
	type MaterialReference,
	type MaterialUsageEvent,
	type MaterialUsageItem,
	type MaterialUsageRequest,
	type MaterialUsageTarget,
	sameMaterialIdentity,
} from "@ext/serach/Searcher";
import { toast } from "@ui-kit/Toast";

export type MaterialUsageNavigationTarget = MaterialUsageTarget & { workspacePath: string };

const ARTICLE_ROOT_SELECTOR = ".article-body .tiptap.ProseMirror, .article-body article";
const DOM_WAIT_TIMEOUT_MS = 1500;

const stripTrailingSlash = (pathname: string) => (pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname);

export const materialUsagePathname = (pathname: string, basePath = ""): string => {
	const resolved = stripTrailingSlash(new URL(parseLinkHref(Url.from({ pathname })), document.URL).pathname);
	const normalizedBase = basePath
		? stripTrailingSlash(new URL(parseLinkHref(Url.from({ pathname: basePath })), document.URL).pathname)
		: "";
	if (
		normalizedBase &&
		normalizedBase !== "/" &&
		(resolved === normalizedBase || resolved.startsWith(`${normalizedBase}/`))
	)
		return stripTrailingSlash(resolved.slice(normalizedBase.length) || "/");
	return resolved;
};

// Read from `document.URL` before `router.query` because wouter's `useSearch` calls `decodeURI`, double-decoding `%2F` in scoped paths.
export const getMaterialUsageFromUrl = (fallbackQuery?: string): string | undefined => {
	if (typeof document !== "undefined") {
		const params = new URL(document.URL).searchParams;
		if (params.has("materialUsage")) return params.get("materialUsage") ?? undefined;
	}
	return fallbackQuery;
};

let cancelCurrent: (() => void) | undefined;
export const cancelMaterialUsageHighlight = () => {
	cancelCurrent?.();
	cancelCurrent = undefined;
};

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object";
const isMaterial = (value: unknown): value is MaterialIdentity =>
	isObject(value) &&
	["fragment", "template"].includes(value.kind as string) &&
	typeof value.owner === "string" &&
	!!value.owner &&
	typeof value.path === "string" &&
	!!value.path;
const isReference = (value: unknown): value is MaterialReference =>
	isObject(value) &&
	["fragment", "template"].includes(value.kind as string) &&
	typeof value.id === "string" &&
	!!value.id &&
	typeof value.lookedUpIn === "string" &&
	(value.scope === undefined || typeof value.scope === "string");

export const parseMaterialUsageTarget = (value: string): MaterialUsageNavigationTarget | undefined => {
	let target: unknown;
	try {
		target = JSON.parse(value);
	} catch (error) {
		if (error instanceof SyntaxError) return;
		throw error;
	}
	if (
		!isObject(target) ||
		!isMaterial(target.material) ||
		!isReference(target.selectionReference) ||
		target.material.kind !== target.selectionReference.kind ||
		typeof target.workspacePath !== "string" ||
		!isObject(target.consumer) ||
		typeof target.consumer.catalogName !== "string" ||
		typeof target.consumer.articlePath !== "string" ||
		typeof target.consumer.language !== "string" ||
		!Array.isArray(target.chain) ||
		!target.chain.every((step) => isObject(step) && isMaterial(step.material) && isReference(step.reference))
	)
		return;
	return target as unknown as MaterialUsageNavigationTarget;
};

const sameReference = (left: MaterialReference, right: MaterialReference) =>
	left.kind === right.kind &&
	left.id === right.id &&
	left.lookedUpIn === right.lookedUpIn &&
	left.scope === right.scope;

const markerMatches = (element: HTMLElement, step: MaterialUsageTarget["chain"][number]) => {
	const data = element.dataset;
	return (
		sameMaterialIdentity(step.material, {
			kind: data.materialKind as MaterialIdentity["kind"],
			owner: data.materialOwner,
			path: data.materialPath,
		}) &&
		sameReference(step.reference, {
			kind: data.materialKind as MaterialIdentity["kind"],
			id: data.materialReferenceId,
			lookedUpIn: data.materialReferenceLookedUpIn,
			scope: data.materialReferenceScope || undefined,
		})
	);
};

const hasLayout = (element: HTMLElement) => {
	if (!element.getClientRects().length) return false;
	if (getComputedStyle(element).visibility === "hidden") return false;
	const rect = element.getBoundingClientRect();
	return rect.width > 0 || rect.height > 0;
};
const layoutFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const waitForDomCondition = <T>(
	signal: AbortSignal,
	find: () => T | undefined,
	timeoutMs = DOM_WAIT_TIMEOUT_MS,
): Promise<T | undefined> => {
	const immediate = find();
	if (immediate !== undefined || signal.aborted) return Promise.resolve(immediate);
	return new Promise<T | undefined>((resolve) => {
		const finish = (value: T | undefined) => {
			clearTimeout(timer);
			observer.disconnect();
			signal.removeEventListener("abort", onAbort);
			resolve(value);
		};
		const onAbort = () => finish(undefined);
		const observer = new MutationObserver(() => {
			const match = find();
			if (match !== undefined) finish(match);
		});
		const timer = setTimeout(() => finish(find()), timeoutMs);
		signal.addEventListener("abort", onAbort, { once: true });
		observer.observe(document.body ?? document.documentElement, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: [
				"data-material-kind",
				"data-material-owner",
				"data-material-path",
				"data-material-reference-id",
				"data-material-reference-looked-up-in",
				"data-material-reference-scope",
				"data-component",
			],
		});
	});
};

const showFallback = (root: HTMLElement, emptyTemplate = false) => {
	const container = document.querySelector<HTMLElement>('[data-testid="article-scroll-container"]');
	if (container) container.scrollTop = 0;
	else scrollToElement(root);
	toast(t(emptyTemplate ? "material-usages.empty-template-fallback" : "material-usages.highlight-fallback"));
};

const collectTemplateBody = (root: HTMLElement): HTMLElement[] => {
	const body = Array.from(root.children).slice(root.matches(".ProseMirror") ? 1 : 0);
	return body.filter(
		(child: HTMLElement) =>
			!child.matches(
				".article-title, [data-component=article-title], .mat-under-article, [data-testid=article-bottom]",
			) && !child.querySelector(".article-title"),
	) as HTMLElement[];
};

const collectFragmentCandidates = (
	root: HTMLElement,
	target: MaterialUsageNavigationTarget,
	chain: MaterialUsageTarget["chain"],
): HTMLElement[] => {
	const markers = Array.from(root.querySelectorAll<HTMLElement>("[data-material-kind]"));
	const selected = chain.filter((step) => sameMaterialIdentity(step.material, target.material));
	const candidates = markers.filter((marker) => selected.some((step) => markerMatches(marker, step)));
	for (const step of [...chain].reverse()) {
		if (step.material.kind !== "fragment" || sameMaterialIdentity(step.material, target.material)) continue;
		candidates.push(...markers.filter((marker) => markerMatches(marker, step)));
	}
	return candidates;
};

export const highlightMaterialUsage = async (
	target: MaterialUsageNavigationTarget,
	api: ApiUrlCreator,
	workspacePath: string,
	expectedPathname?: string,
) => {
	cancelMaterialUsageHighlight();
	const controller = new AbortController();
	const basePath = api.basePath ?? "";
	const route = document.URL;
	const expectedPath = expectedPathname ?? materialUsagePathname(new URL(route).pathname, basePath);
	let highlighted: HTMLElement[] = [];
	let editorHighlight: { root: HTMLElement; style: HTMLStyleElement } | undefined;
	let timer: ReturnType<typeof setTimeout>;
	let visibilityListener: (() => void) | undefined;
	const clearHighlight = () => {
		clearTimeout(timer);
		for (const element of highlighted) element.removeAttribute("data-material-usage-highlight");
		highlighted = [];
		if (editorHighlight) {
			editorHighlight.root.classList.remove("material-usage-editor");
			editorHighlight.style.remove();
			editorHighlight = undefined;
		}
		if (visibilityListener) document.removeEventListener("visibilitychange", visibilityListener);
		visibilityListener = undefined;
	};
	const cancel = () => {
		controller.abort();
		clearHighlight();
	};
	cancelCurrent = cancel;
	const active = () =>
		!controller.signal.aborted &&
		(expectedPathname
			? materialUsagePathname(new URL(document.URL).pathname, basePath) === expectedPath
			: document.URL === route);
	const currentConsumer = () =>
		target.workspacePath === workspacePath &&
		api.catalogName === target.consumer.catalogName &&
		api.articlePath === target.consumer.articlePath;
	if (!currentConsumer()) return;
	const run = async () => {
		const request: MaterialUsageRequest = {
			material: target.material,
			selectionReference: target.selectionReference,
			workspacePath,
			coverage: {
				type: "article",
				catalogName: target.consumer.catalogName,
				articlePath: target.consumer.articlePath,
				language: target.consumer.language,
			},
		};
		const response = await FetchService.fetchInBackground<unknown>(
			api.getMaterialUsages(request),
			JSON.stringify(request),
			MimeTypes.json,
			undefined,
			controller.signal,
		);
		if (!active()) return;
		if (!response.ok) {
			if (isRefusal(response.status)) {
				const root = await waitForDomCondition(
					controller.signal,
					() => document.querySelector<HTMLElement>(ARTICLE_ROOT_SELECTOR) ?? undefined,
				);
				if (active() && root) showFallback(root);
			}
			return;
		}
		if (!response.body) throw new DefaultError(t("try-again"));
		const reader = response.body.getReader();
		let confirmed: MaterialUsageItem;
		let complete = false;
		try {
			for await (const event of readNDJson<MaterialUsageEvent>(reader, controller.signal, true)) {
				if (!active()) return;
				if (event.type === "catalog") {
					if (!Array.isArray(event.items)) throw new DefaultError(t("try-again"));
					confirmed = event.items.find((item) => {
						const parsed = parseMaterialUsageTarget(JSON.stringify({ ...item.target, workspacePath }));
						return (
							parsed &&
							sameMaterialIdentity(parsed.material, target.material) &&
							sameReference(parsed.selectionReference, target.selectionReference) &&
							parsed.consumer.catalogName === target.consumer.catalogName &&
							parsed.consumer.articlePath === target.consumer.articlePath &&
							parsed.consumer.language === target.consumer.language &&
							materialUsagePathname(item.article.pathname) === expectedPath
						);
					});
				} else if (event.type === "complete" || event.type === "partial") {
					complete = true;
					if (event.type === "partial") {
						if (event.error) {
							ErrorConfirmService.notify(event.error as DefaultError);
							return;
						}
						confirmed = undefined;
					}
					break;
				} else throw new DefaultError(t("try-again"));
			}
		} finally {
			try {
				await reader.cancel();
			} finally {
				reader.releaseLock();
			}
		}
		if (!complete) throw new DefaultError(t("try-again"));
		const isTemplate = target.material.kind === "template";
		const root = await waitForDomCondition(controller.signal, () => {
			const container = document.querySelector<HTMLElement>(ARTICLE_ROOT_SELECTOR);
			if (!container) return undefined;
			if (!confirmed || isTemplate) return container;
			return collectFragmentCandidates(container, target, confirmed.target.chain).length ? container : undefined;
		});
		if (!active()) return;
		const resolvedRoot = root ?? document.querySelector<HTMLElement>(ARTICLE_ROOT_SELECTOR);
		if (!resolvedRoot) return;
		const fallback = (emptyTemplate = false) => showFallback(resolvedRoot, emptyTemplate);
		if (!confirmed) return fallback();
		let element: HTMLElement;
		let candidates: HTMLElement[];
		let templateBody: HTMLElement[];
		if (isTemplate) {
			templateBody = collectTemplateBody(resolvedRoot);
			candidates = templateBody.filter(
				(child) =>
					!!(
						child.textContent?.trim() ||
						child.matches("img, video, iframe, svg, hr") ||
						child.querySelector("img, video, iframe, svg, hr")
					) && hasLayout(child),
			);
			if (!candidates.length) return fallback(true);
		} else {
			candidates = collectFragmentCandidates(resolvedRoot, target, confirmed.target.chain);
		}
		let additional: HTMLElement[] = [];
		const stillConfirmed = (candidate: HTMLElement) =>
			isTemplate || confirmed.target.chain.some((step) => markerMatches(candidate, step));
		element = undefined;
		for (const candidate of candidates) {
			additional = revealHiddenElement(candidate);
			await layoutFrame();
			await layoutFrame();
			if (!active() || !resolvedRoot.isConnected) return;
			if (resolvedRoot.contains(candidate) && hasLayout(candidate) && stillConfirmed(candidate)) {
				element = candidate;
				break;
			}
		}
		if (!element) return fallback();
		scrollToElement(element);
		const start = async () => {
			if (document.visibilityState !== "visible") return;
			if (visibilityListener) document.removeEventListener("visibilitychange", visibilityListener);
			visibilityListener = undefined;
			clearHighlight();
			await layoutFrame();
			if (!active() || !resolvedRoot.contains(element)) return;
			if (!stillConfirmed(element)) return fallback();
			const elements = isTemplate
				? templateBody.filter((block) => resolvedRoot.contains(block) && hasLayout(block))
				: [element];
			const editorOwned =
				resolvedRoot.matches(".ProseMirror") && (isTemplate || element.dataset.component !== "fragment");
			if (editorOwned) {
				let selector: string;
				if (isTemplate) {
					const body = new Set(templateBody);
					const excluded = Array.from(resolvedRoot.children, (child, index) =>
						body.has(child as HTMLElement) ? "" : `:not(:nth-child(${index + 1}))`,
					).join("");
					selector = `.material-usage-editor > *${excluded}`;
				} else {
					const path: string[] = [];
					for (let node = element; node !== resolvedRoot; node = node.parentElement)
						path.unshift(`:nth-child(${Array.from(node.parentElement.children).indexOf(node) + 1})`);
					selector = `.material-usage-editor > ${path.join(" > ")}`;
				}
				const style = document.createElement("style");
				style.id = "material-usage-highlight-style";
				style.textContent = `${selector} { animation: BLINK_ANIMATION 1.5s forwards linear; }
@media (prefers-reduced-motion: reduce) { ${selector} { animation: none; background-color: var(--search-fragment-highlight-bg); } }`;
				resolvedRoot.classList.add("material-usage-editor");
				document.head.append(style);
				editorHighlight = { root: resolvedRoot, style };
			}
			highlighted = editorOwned ? additional : [...elements, ...additional];
			for (const item of highlighted) item.setAttribute("data-material-usage-highlight", "true");
			timer = setTimeout(clearHighlight, 1500);
		};
		visibilityListener = () => void start();
		document.addEventListener("visibilitychange", visibilityListener);
		await start();
	};
	try {
		await run();
	} catch (error) {
		if (!active() || isAbortError(error)) return;
		ErrorConfirmService.notify(
			error instanceof DefaultError
				? error
				: new DefaultError(null, error, { errorCode: ErrorCode.CommandFailed }),
		);
	}
};

export const highlightMaterialUsageByUrl = (api: ApiUrlCreator, workspacePath: string, materialUsageQuery?: string) => {
	const value = getMaterialUsageFromUrl(materialUsageQuery);
	if (!value) {
		cancelMaterialUsageHighlight();
		return;
	}
	const target = parseMaterialUsageTarget(value);
	if (target) return highlightMaterialUsage(target, api, workspacePath);
	cancelMaterialUsageHighlight();
};
