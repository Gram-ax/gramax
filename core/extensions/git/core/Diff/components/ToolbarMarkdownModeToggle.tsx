import { useRouter } from "@core/Api/useRouter";
import PageDataContext from "@core-ui/ContextServices/PageDataContext";
import { useIsRevision } from "@ext/git/actions/Revisions/logic/hooks/useIsRevision";
import { setStoredMarkdownMode, useStoredMarkdownMode } from "@ext/git/core/Diff/components/store/DiffPreferenceStore";
import { useIsDiffView } from "@ext/git/core/Diff/logic/hooks/useIsDiffView";
import t from "@ext/localization/locale/translate";
import { GlassToolbarIcon, GlassToolbarToggleButton } from "@ui-kit/GlassToolbar";
import { useCallback } from "react";

export const ToolbarMarkdownModeToggle = () => {
	const router = useRouter();
	const isReadOnly = PageDataContext.value.conf.isReadOnly;
	const isDiffView = useIsDiffView();
	const isRevision = useIsRevision();
	const storedMarkdown = useStoredMarkdownMode();
	const isMarkdown = isRevision
		? router.query?.mode === "markdown"
		: router.query?.mode === "markdown" || storedMarkdown;

	const toggleMarkdownMode = useCallback(() => {
		if (!isRevision) {
			setStoredMarkdownMode(!isMarkdown);
			if (router.query?.mode === "markdown") {
				router.pushQuery({ ...(router.query || {}), mode: undefined });
			} else if (typeof refreshPage === "function") {
				void refreshPage();
			}
			return;
		}
		router.pushQuery({ ...(router.query || {}), mode: isMarkdown ? undefined : "markdown" });
	}, [isMarkdown, isRevision, router]);

	const disabled = !isRevision && !isDiffView && isReadOnly;

	return (
		<GlassToolbarToggleButton
			active={isMarkdown}
			data-qa="markdown-mode-toggle"
			disabled={disabled}
			disabledReason={t("disabled-reason.mode-read-only")}
			onClick={toggleMarkdownMode}
			tooltipText={t("editor.modes.source-text")}
		>
			<GlassToolbarIcon icon="square-m" />
		</GlassToolbarToggleButton>
	);
};
