import { ARTICLE_SELECTOR, SKIPPED_SELECTOR } from "@components/Article/SearchHandler/logic/articleText";
import { useAgentChatVisibility } from "@ext/agent/components/hooks/useAgentChatVisibility";
import { useAgentOpenCatalogPaths } from "@ext/agent/components/hooks/useAgentOpenCatalogPaths";
import { setAgentChatIsOpen } from "@ext/agent/components/store/AgentChatIsOpenStore";
import { setQuote } from "@ext/agent/components/store/ChatStore";
import t from "@ext/localization/locale/translate";
import { GlassToolbar, GlassToolbarButton, GlassToolbarIcon, GlassToolbarText } from "@ui-kit/GlassToolbar";
import { type ReadSelection, SelectionAnchor, useSelectionSpot } from "@ui-kit/SelectionAnchor";
import { useCallback } from "react";
import { create } from "zustand";

const useArticleSelectionToolbarStore = create<{ commentToolbarCount: number }>(() => ({ commentToolbarCount: 0 }));

export const registerCommentSelectionToolbar = (): (() => void) => {
	useArticleSelectionToolbarStore.setState((state) => ({ commentToolbarCount: state.commentToolbarCount + 1 }));
	return () => {
		useArticleSelectionToolbarStore.setState((state) => ({
			commentToolbarCount: Math.max(0, state.commentToolbarCount - 1),
		}));
	};
};

export const extractArticleSelectionText = (range: Range): string => {
	const fragment = range.cloneContents();
	for (const skipped of fragment.querySelectorAll(SKIPPED_SELECTOR)) skipped.remove();
	return fragment.textContent.trim();
};

const readArticleSelectionText: ReadSelection<string> = (range) => {
	const article = document.querySelector<HTMLElement>(ARTICLE_SELECTOR);
	if (!article?.contains(range.commonAncestorContainer)) return null;
	return extractArticleSelectionText(range) || null;
};

interface SelectionAskAgentButtonProps {
	getText: () => string | null;
	onAfterClick?: () => void;
}

export const SelectionAskAgentButton = ({ getText, onAfterClick }: SelectionAskAgentButtonProps) => {
	const { openCatalogName, openItemPath } = useAgentOpenCatalogPaths();

	const onClick = useCallback(() => {
		const text = getText()?.trim();
		onAfterClick?.();
		if (!text) return;

		setQuote(
			openCatalogName && openItemPath ? { text, catalogName: openCatalogName, itemPath: openItemPath } : { text },
		);
		setAgentChatIsOpen(true);
		window.getSelection()?.removeAllRanges();
	}, [getText, onAfterClick, openCatalogName, openItemPath]);

	return (
		<GlassToolbarButton data-testid="selection-ask-agent" onClick={onClick}>
			<GlassToolbarIcon icon="sparkles" />
			<GlassToolbarText className="whitespace-nowrap text-sm leading-4 font-normal">
				{t("agent.ask-agent")}
			</GlassToolbarText>
		</GlassToolbarButton>
	);
};

const StandaloneArticleSelectionAskAgent = () => {
	const { spot, hold, release } = useSelectionSpot(readArticleSelectionText);
	const text = spot?.value ?? null;
	const getText = useCallback(() => text, [text]);

	if (!spot) return null;

	return (
		<SelectionAnchor onPointerDown={hold} spot={spot}>
			<GlassToolbar variant="single">
				<SelectionAskAgentButton getText={getText} onAfterClick={release} />
			</GlassToolbar>
		</SelectionAnchor>
	);
};

export const ArticleSelectionAskAgent = () => {
	const { showToggle } = useAgentChatVisibility();
	const hasCommentToolbar = useArticleSelectionToolbarStore((state) => state.commentToolbarCount > 0);

	if (!showToggle || hasCommentToolbar) return null;
	return <StandaloneArticleSelectionAskAgent />;
};
