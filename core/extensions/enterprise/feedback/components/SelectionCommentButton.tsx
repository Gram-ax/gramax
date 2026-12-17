import { ARTICLE_SELECTOR } from "@components/Article/SearchHandler/logic/articleText";
import {
	buildSelectionQuote,
	judgeSelection,
	type TextQuote,
} from "@components/Article/SearchHandler/logic/selectionAnchor";
import { useAgentChatVisibility } from "@ext/agent/components/hooks/useAgentChatVisibility";
import {
	extractArticleSelectionText,
	registerCommentSelectionToolbar,
	SelectionAskAgentButton,
} from "@ext/agent/components/panel/ArticleSelectionAskAgent";
import t from "@ext/localization/locale/translate";
import {
	GlassToolbar,
	GlassToolbarButton,
	GlassToolbarIcon,
	GlassToolbarSeparator,
	GlassToolbarText,
} from "@ui-kit/GlassToolbar";
import { type ReadSelection, SelectionAnchor, useSelectionSpot } from "@ui-kit/SelectionAnchor";
import { useCallback, useEffect, useMemo } from "react";

interface SelectionCommentButtonProps {
	onComment: (quote: TextQuote) => void;
}

type ArticleSelectionVerdict = "short" | "fits" | "long";

const findArticle = () => document.querySelector<HTMLElement>(ARTICLE_SELECTOR);

export const SelectionCommentButton = ({ onComment }: SelectionCommentButtonProps) => {
	const { showToggle: showAskAgent } = useAgentChatVisibility();

	useEffect(() => registerCommentSelectionToolbar(), []);

	const readArticleSelection = useMemo<ReadSelection<ArticleSelectionVerdict>>(
		() => (range) => {
			const article = findArticle();
			if (!article?.contains(range.commonAncestorContainer)) return null;
			const verdict = judgeSelection(range);
			if (verdict !== "short") return verdict;
			if (!showAskAgent || !extractArticleSelectionText(range)) return null;
			return "short";
		},
		[showAskAgent],
	);

	const { spot, hold, release } = useSelectionSpot(readArticleSelection);

	const range = spot?.range;
	const onClick = useCallback(() => {
		const article = findArticle();
		const quote = article && range ? buildSelectionQuote(article, range) : null;
		release();
		if (quote) onComment(quote);
	}, [onComment, range, release]);

	const getAgentQuoteText = useCallback(() => (range ? extractArticleSelectionText(range) : null), [range]);

	const showComment = spot?.value === "fits";
	const showTooLong = spot?.value === "long";
	if (!spot || (!showComment && !showTooLong && !showAskAgent)) return null;

	const singleButton = !showTooLong && Number(showComment) + Number(showAskAgent) === 1;

	return (
		<SelectionAnchor onPointerDown={hold} spot={spot}>
			<GlassToolbar variant={singleButton ? "single" : undefined}>
				{showTooLong && (
					<GlassToolbarText className="whitespace-nowrap text-sm leading-4 font-normal">
						{t("article.feedback.quote.too-long")}
					</GlassToolbarText>
				)}
				{showComment && (
					<GlassToolbarButton data-testid="selection-comment" onClick={onClick}>
						<GlassToolbarIcon icon="comment" />
						<GlassToolbarText className="whitespace-nowrap text-sm leading-4 font-normal">
							{t("article.feedback.quote.comment")}
						</GlassToolbarText>
					</GlassToolbarButton>
				)}
				{(showComment || showTooLong) && showAskAgent && <GlassToolbarSeparator />}
				{showAskAgent && <SelectionAskAgentButton getText={getAgentQuoteText} onAfterClick={release} />}
			</GlassToolbar>
		</SelectionAnchor>
	);
};
