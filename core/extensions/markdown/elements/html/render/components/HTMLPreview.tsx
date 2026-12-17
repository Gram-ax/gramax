import type Theme from "@ext/Theme/Theme";
import { IconButton } from "@ui-kit/Button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@ui-kit/Dialog";
import { previewModalStyles } from "@ui-kit/Dialog/previewModalStyles";
import { Icon } from "@ui-kit/Icon";
import { useEffect, useMemo, useRef } from "react";
import { HTML_SANDBOX, sandboxedHtmlDocument } from "../../logic/sandboxedHtml";

export interface HTMLPreviewProps {
	content: string;
	theme?: Theme;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	closeLabel: string;
}

const CLOSE_MESSAGE = "html-preview:close";
const escapeScript = `<script>
addEventListener("keydown", (event) => {
	if (event.key === "Escape" && !event.defaultPrevented)
		parent.postMessage({ type: "${CLOSE_MESSAGE}" }, "*");
});
</script>`;

const HTMLPreview = ({ content, theme, open, onOpenChange, closeLabel }: HTMLPreviewProps) => {
	const iframeRef = useRef<HTMLIFrameElement>(null);
	const srcDoc = useMemo(() => sandboxedHtmlDocument(content, theme) + escapeScript, [content, theme]);

	useEffect(() => {
		if (!open) return;
		// The selected block's toolbar handles Escape during window capture.
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			onOpenChange(false);
		};
		const onMessage = (event: MessageEvent) => {
			if (event.source !== iframeRef.current?.contentWindow || event.data?.type !== CLOSE_MESSAGE) return;
			onOpenChange(false);
		};
		window.addEventListener("keydown", onKeyDown, { capture: true });
		window.addEventListener("message", onMessage);
		return () => {
			window.removeEventListener("keydown", onKeyDown, { capture: true });
			window.removeEventListener("message", onMessage);
		};
	}, [open, onOpenChange]);

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent aria-describedby={undefined} data-modal-root showCloseButton={false} size="preview">
				<header className={previewModalStyles.header}>
					<div className="flex min-w-0 items-center gap-3">
						<div className={previewModalStyles.icon}>
							<Icon icon="code" />
						</div>
						<DialogTitle className={previewModalStyles.title}>HTML</DialogTitle>
					</div>
					<DialogClose asChild>
						<IconButton aria-label={closeLabel} icon="x" title={closeLabel} type="button" variant="text" />
					</DialogClose>
				</header>
				<div className="min-h-0 min-w-0 bg-primary-bg p-6 max-[860px]:p-3">
					<iframe
						className="block h-full w-full border-0"
						ref={iframeRef}
						referrerPolicy="no-referrer"
						sandbox={HTML_SANDBOX}
						srcDoc={srcDoc}
						title="HTML preview"
					/>
				</div>
			</DialogContent>
		</Dialog>
	);
};

export default HTMLPreview;
