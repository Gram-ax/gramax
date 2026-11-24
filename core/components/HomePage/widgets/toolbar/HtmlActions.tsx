import t from "@ext/localization/locale/translate";
import type { HtmlWidgetProps } from "@ext/workspace/WorkspaceConfig";
import { GlassToolbarButton, GlassToolbarIcon } from "@ui-kit/GlassToolbar";
import { lazy, Suspense, useState } from "react";
import { checkHtml } from "../html/validateHtmlWidget";

const HTMLEditor = lazy(() => import("@ext/markdown/elements/html/edit/components/HTMLEditButton"));

const htmlError = (html: string): string | null => {
	if (!checkHtml(html)) return null;
	return t("widget-html-invalid");
};

interface HtmlActionsProps {
	html: HtmlWidgetProps["html"];
	update: (props: Partial<HtmlWidgetProps>) => void;
}

const HtmlActions = ({ html, update }: HtmlActionsProps) => {
	const [editing, setEditing] = useState(false);
	const label = t("edit2");
	const unavailable = html === undefined;

	return (
		<>
			<GlassToolbarButton
				aria-label={label}
				disabled={unavailable}
				disabledReason={unavailable ? t("widget-html-unreadable") : undefined}
				onClick={() => setEditing(true)}
				tooltipText={label}
			>
				<GlassToolbarIcon icon="pencil" />
			</GlassToolbarButton>
			{editing && !unavailable && (
				<Suspense fallback={null}>
					<HTMLEditor
						content={html}
						description={t("widget-html-field-hint")}
						onClose={() => setEditing(false)}
						onSave={(next) => update({ html: next })}
						validate={htmlError}
					/>
				</Suspense>
			)}
		</>
	);
};

export default HtmlActions;
