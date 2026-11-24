import { useArticleWidthStyle } from "@components/Layouts/CatalogLayout/ArticleLayout/useArticleDimensions";
import type {
	OpenApiDiagnostic,
	OpenApiDocElement,
	OpenApiErrorEvent,
	OpenApiMessages,
	OpenApiSpec,
} from "@gramax/openapi-viewer";
import { defineOpenApiElements } from "@gramax/openapi-viewer";
import "@gramax/openapi-viewer/style.css";
// Gramax's own token bridge. Loaded after the package's stylesheet so its overrides win, and from here
// rather than core/styles/main.css so nothing outside this extension has to know the viewer exists.
import "@ext/markdown/elements/openApi/render/openapi-viewer-theme.css";
import renderOpenApiCode from "@ext/markdown/elements/openApi/render/openApiCode";
import renderOpenApiMarkdown from "@ext/markdown/elements/openApi/render/openApiMarkdown";
import openApiRequestExecutor from "@ext/markdown/elements/openApi/render/openApiRequestExecutor";
import watchTableScrollShadows from "@ext/markdown/elements/openApi/render/tableScrollShadows";
import { useEffect, useRef } from "react";

interface OpenApiViewerProps {
	spec: OpenApiSpec;
	hideInfo?: boolean;
	hideSchemas?: boolean;
	isPrint?: boolean;
	messages?: Partial<OpenApiMessages>;
	showDiagnostics?: boolean;
	showErrorShell?: boolean;
	onError?: (error: Error, phase: string, diagnostics: OpenApiDiagnostic[]) => void;
	onRendered?: (diagnostics: OpenApiDiagnostic[]) => void;
}

/**
 * React wrapper around the <openapi-doc> custom element. This whole module (and the package it imports)
 * is loaded lazily from render/OpenApi.tsx, so its weight never lands in the main app bundle.
 */
const OpenApiViewer = ({
	spec,
	hideInfo,
	hideSchemas,
	isPrint,
	messages,
	showDiagnostics = true,
	showErrorShell = true,
	onError,
	onRendered,
}: OpenApiViewerProps) => {
	const articleWidthStyle = useArticleWidthStyle();
	const containerRef = useRef<HTMLDivElement>(null);
	const docRef = useRef<OpenApiDocElement>(null);
	// The mount effect below creates the custom element exactly once ([] deps) and attaches its listeners
	// then -- callbacks read through these refs so a caller with an unstable onError/onRendered (e.g. the
	// spec editor preview, which rebuilds its callback on every keystroke) never fires a stale closure.
	const onErrorRef = useRef(onError);
	onErrorRef.current = onError;
	const onRenderedRef = useRef(onRendered);
	onRenderedRef.current = onRendered;

	// biome-ignore lint/correctness/useExhaustiveDependencies(messages): read once at mount, matching every other localized component (t() is a plain read, not reactive) — the element itself must also only be created once
	// biome-ignore lint/correctness/useExhaustiveDependencies(isPrint): a print view is mounted for printing and never toggles back
	useEffect(() => {
		defineOpenApiElements({
			messages,
			renderMarkdown: renderOpenApiMarkdown,
			renderCode: renderOpenApiCode,
			requestExecutor: openApiRequestExecutor,
		});
		const el = document.createElement("openapi-doc") as OpenApiDocElement;
		// The authorization dialog and every list go to the page, not into the article: a modal dialog hides
		// everything around it with `aria-hidden`, and inside the editor that is the article's own paragraphs,
		// which ProseMirror re-reads — rebuilding this node and the dialog with it.
		el.portalContainer = document.body;
		// The export's copy is drawn for paper from its first paint: the layout is declared on the element before
		// the paginator measures it, so nothing grows after a block has been placed in its page box -- which is
		// what the element's own `beforeprint` handling used to do, and why it had to be shadowed here. Paper
		// prints every operation open (the PO's decision) and none of the screen's own things: search, the
		// request mode, the Try it panel and the token typed into Authorize. The reader's document is not touched:
		// the export renders a fresh copy, and the reader's page hides `body` under `@media print`
		// (core/styles/global.css), so nothing of it reaches paper on Ctrl+P either.
		if (isPrint) el.setAttribute("layout", "print");
		const handleError = (event: Event) => {
			const { error, phase } = (event as OpenApiErrorEvent).detail;
			onErrorRef.current?.(error, phase, el.diagnostics);
		};
		const unwatchTables = watchTableScrollShadows(el);
		const handleUpdated = () => {
			const rendered = !!el.model && el.model.validationErrors.length === 0;
			el.toggleAttribute("data-openapi-rendered", rendered);
			if (!rendered) return;
			onRenderedRef.current?.(el.diagnostics);
		};
		el.addEventListener("openapi-error", handleError);
		el.addEventListener("openapi-updated", handleUpdated);
		docRef.current = el;
		containerRef.current?.appendChild(el);
		return () => {
			el.removeEventListener("openapi-error", handleError);
			el.removeEventListener("openapi-updated", handleUpdated);
			unwatchTables();
			el.remove();
			docRef.current = null;
		};
	}, []);

	// Everything the block decides about its own display. Properties cost nothing until something paints, so
	// they are written straight away — and only the repaint waits a microtask: an effect runs inside React's
	// commit, where the element's synchronous paint is refused and React says so on every toggle ("Consider
	// moving this call to a scheduler task or micro task").
	//
	// A block that has no document yet needs no repaint at all: the effect below brings the spec, and it is
	// drawn with these already set. Without that, an option the block was mounted with -- schemas off, header
	// off -- was drawn once as if it were on and taken away a microtask later.
	//
	// A repaint and not the spec setter, which unconditionally resets server/serverVariables and would wipe
	// what a reader typed into Try it.
	useEffect(() => {
		const doc = docRef.current;
		if (!doc) return;
		doc.showDiagnostics = showDiagnostics;
		doc.showErrorShell = showErrorShell;
		doc.hideInfo = !!hideInfo;
		doc.hideSchemas = !!hideSchemas;
		if (!doc.model) return;
		doc.removeAttribute("data-openapi-rendered");
		queueMicrotask(() => docRef.current?.render());
	}, [showDiagnostics, showErrorShell, hideInfo, hideSchemas]);

	useEffect(() => {
		if (!docRef.current) return;
		docRef.current.removeAttribute("data-openapi-rendered");
		docRef.current.spec = spec;
	}, [spec]);

	return <div data-testid="open-api-viewer" ref={containerRef} style={articleWidthStyle} />;
};

export default OpenApiViewer;
