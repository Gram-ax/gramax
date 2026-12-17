import { ArticleComponentResizer } from "@ext/article/Components/ArticleComponentResizer";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import { type ReactElement, useEffect, useMemo, useRef } from "react";
import { HTML_SANDBOX, sandboxedHtmlDocument } from "../../logic/sandboxedHtml";
import { useResolveHtmlOptions } from "../../logic/useResolveHtmlOptions";

type HtmlProps = {
	content: string;
	className?: string;
	scale?: number | string;
	isPrint?: boolean;
	/** In the editor the resizer is rendered by HTMLComponent around the whole node view. */
	inEditor?: boolean;
};

const Html = ({ content, className, scale, isPrint, inEditor }: HtmlProps): ReactElement => {
	const iframeRef = useRef<HTMLIFrameElement>(null);
	const iframeId = useMemo(() => `iframe-${Math.random().toString(36).slice(2)}`, []);
	const { theme } = useResolveHtmlOptions();
	const srcDoc = useMemo(() => sandboxedHtmlDocument(content, theme, iframeId), [content, iframeId, theme]);

	useEffect(() => {
		const onMessage = (e: MessageEvent) => {
			if (e.data?.type === "embed:height" && e.data?.iframeId === iframeId) {
				const height = `${e.data.h}px`;
				if (iframeRef.current.style.height === height) return;
				iframeRef.current.style.height = height;
			}
		};

		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, [iframeId]);

	const block = (
		<BlockFrame asChild>
			<div className={`${className ?? ""} focus-pointer-events`} data-testid="html-block">
				<iframe
					data-hover-target="true"
					frameBorder={0}
					ref={iframeRef}
					referrerPolicy="no-referrer"
					sandbox={HTML_SANDBOX}
					srcDoc={srcDoc}
					style={{ border: 0, height: 200 }}
					title="embedded-html"
					width="100%"
				/>
			</div>
		</BlockFrame>
	);

	if (inEditor) return block;

	return (
		<div data-component="html" data-resize-container>
			<ArticleComponentResizer defaultScale="100%" disabled isPrint={isPrint} scale={scale}>
				{block}
			</ArticleComponentResizer>
		</div>
	);
};

export default Html;
