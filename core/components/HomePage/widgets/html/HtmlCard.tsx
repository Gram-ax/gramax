import { getExecutingEnvironment } from "@app/resolveModule/env";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { HTML_SANDBOX, sandboxedHtmlDocument } from "@ext/markdown/elements/html/logic/sandboxedHtml";
import { useResolveHtmlOptions } from "@ext/markdown/elements/html/logic/useResolveHtmlOptions";
import type { HtmlWidgetLayoutItem, HtmlWidgetProps } from "@ext/workspace/WorkspaceConfig";
import { GlassToolbar, GlassToolbarButton, GlassToolbarIcon } from "@ui-kit/GlassToolbar";
import { useEffect, useMemo, useState } from "react";
import { CREDENTIALLESS_FRAME } from "../credentiallessFrame";
import WidgetPlaceholder from "../WidgetPlaceholder";
import type { WidgetEdit } from "../widgetEdit";
import { widgetCardStyles } from "../widgetStyles";
import { parseWidgetHtml, type WidgetHtml } from "./parseWidgetHtml";

interface HtmlCardProps {
	widget: HtmlWidgetLayoutItem;
	edit?: WidgetEdit<HtmlWidgetProps>;
}

const EMBED_SANDBOX = "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation";

const embedSandbox = (src: string) => {
	const host = new URL(src).hostname;
	const trusted = [
		"www.youtube-nocookie.com",
		"www.youtube.com",
		"player.vimeo.com",
		"www.loom.com",
		"www.figma.com",
		"miro.com",
		"docs.google.com",
	].includes(host);
	return trusted ? `${EMBED_SANDBOX} allow-same-origin` : EMBED_SANDBOX;
};

const EmbedFrame = ({ src, title }: { src: string; title: string }) => {
	const [loaded, setLoaded] = useState(false);
	return (
		<>
			{!loaded && (
				<div className="absolute inset-0 flex items-center justify-center bg-secondary-bg text-xs text-muted">
					{t("widget-loading")}
				</div>
			)}
			<iframe
				{...CREDENTIALLESS_FRAME}
				allow="fullscreen; picture-in-picture; clipboard-write"
				className={cn(
					"absolute inset-0 h-full w-full border-0 bg-white transition-opacity",
					loaded ? "opacity-100" : "opacity-0",
				)}
				loading="lazy"
				onLoad={() => setLoaded(true)}
				referrerPolicy="strict-origin-when-cross-origin"
				sandbox={embedSandbox(src)}
				src={src}
				title={title}
			/>
		</>
	);
};

const SandboxedHtmlFrame = ({ html, title }: { html: string; title: string }) => {
	const { theme } = useResolveHtmlOptions();
	const srcDoc = useMemo(
		() => sandboxedHtmlDocument(html, theme, undefined, { allowExternalFrames: true }),
		[html, theme],
	);
	return (
		<iframe
			{...CREDENTIALLESS_FRAME}
			className="absolute inset-0 h-full w-full border-0"
			referrerPolicy="no-referrer"
			sandbox={HTML_SANDBOX}
			srcDoc={srcDoc}
			title={title}
		/>
	);
};

type HtmlFrameContent = Extract<WidgetHtml, { kind: "frame" | "html" }>;

const HtmlFrame = ({ content }: { content: HtmlFrameContent }) =>
	content.kind === "frame" ? (
		<EmbedFrame key={content.src} src={content.src} title={t("widget-html")} />
	) : (
		<SandboxedHtmlFrame html={content.html} title={t("widget-html")} />
	);

/** The card itself grows over the page: a `Dialog` would render a second iframe and load the content again. */
const useExpandedCard = (canExpand: boolean) => {
	const [expanded, setExpanded] = useState(false);
	if (expanded && !canExpand) setExpanded(false);

	useEffect(() => {
		if (!expanded) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") setExpanded(false);
		};
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [expanded]);

	return { expanded, setExpanded };
};

interface HtmlCardBodyProps {
	content: WidgetHtml | { kind: "unavailable" };
	editMode: boolean;
	invalid: boolean;
	compact: boolean;
}

const placeholderKey = (kind: "empty" | "invalid", editMode: boolean) => {
	if (kind === "invalid") return "widget-html-invalid";
	return editMode ? "widget-html-drop" : "widget-empty";
};

const HtmlCardBody = ({ content, editMode, invalid, compact }: HtmlCardBodyProps) => {
	if (content.kind === "unavailable")
		return (
			<WidgetPlaceholder compact={compact} icon="triangle-alert">
				<span className="text-status-error">{t("widget-html-unreadable")}</span>
			</WidgetPlaceholder>
		);
	if (content.kind === "empty" || content.kind === "invalid")
		return (
			<WidgetPlaceholder compact={compact} icon="code">
				<span className={cn(invalid && "text-status-error")}>{t(placeholderKey(content.kind, editMode))}</span>
			</WidgetPlaceholder>
		);

	if (
		content.kind === "frame" &&
		getExecutingEnvironment() === "web" &&
		typeof HTMLIFrameElement !== "undefined" &&
		!("credentialless" in HTMLIFrameElement.prototype)
	)
		return (
			<WidgetPlaceholder compact={compact} icon="external-link">
				<span>{t("widget-html-browser-unsupported")}</span>
			</WidgetPlaceholder>
		);

	return (
		<div className="relative min-h-0 flex-1 overflow-hidden rounded-[inherit]">
			<HtmlFrame content={content} />
			{/* the frame would swallow the pointer; this keeps the card clickable and draggable while editing */}
			{editMode && <div className={cn("absolute inset-0", invalid && "border border-status-error")} />}
		</div>
	);
};

interface HtmlCardControlsProps {
	expanded: boolean;
	setExpanded: (expanded: boolean) => void;
}

const HtmlCardControls = ({ expanded, setExpanded }: HtmlCardControlsProps) => (
	<div
		className={cn(
			"absolute z-10 transition-opacity",
			expanded ? "top-2 right-2" : "right-0 bottom-full pb-2",
			expanded
				? "opacity-100"
				: "opacity-0 focus-within:opacity-100 group-hover/html:opacity-100 [@media(hover:none)]:opacity-100",
		)}
	>
		<GlassToolbar variant="single">
			<GlassToolbarButton
				focusable
				hotKey={expanded ? "Esc" : undefined}
				onClick={() => setExpanded(!expanded)}
				tooltipText={t(expanded ? "widget-collapse" : "widget-expand")}
			>
				<GlassToolbarIcon icon={expanded ? "minimize-2" : "maximize"} />
			</GlassToolbarButton>
		</GlassToolbar>
	</div>
);

const isFrameContent = (content: HtmlCardBodyProps["content"]): content is HtmlFrameContent =>
	content.kind === "frame" || content.kind === "html";

const HtmlCard = ({ widget, edit }: HtmlCardProps) => {
	const editMode = Boolean(edit);
	const content: HtmlCardBodyProps["content"] =
		widget.props.html === undefined ? { kind: "unavailable" } : parseWidgetHtml(widget.props.html);
	const expandable = isFrameContent(content) && !editMode ? content : null;
	const { expanded, setExpanded } = useExpandedCard(Boolean(expandable));

	return (
		<>
			{expanded && (
				<div
					className="fixed inset-0 z-[var(--z-index-ui-kit-modal)] bg-black/50"
					onClick={() => setExpanded(false)}
				/>
			)}
			<div
				className={cn(
					widgetCardStyles(),
					"group/html flex-col overflow-visible",
					expanded && "fixed inset-6 z-[var(--z-index-ui-kit-modal)] h-auto w-auto shadow-hard-base",
				)}
				data-expanded={expanded || undefined}
				data-widget-card="html"
				{...(expanded ? { role: "dialog", "aria-modal": true, "aria-label": t("widget-html") } : {})}
			>
				<HtmlCardBody
					compact={widget.h === 1}
					content={content}
					editMode={editMode}
					invalid={edit?.error === "html"}
				/>
				{expandable && <HtmlCardControls expanded={expanded} setExpanded={setExpanded} />}
			</div>
		</>
	);
};

export default HtmlCard;
