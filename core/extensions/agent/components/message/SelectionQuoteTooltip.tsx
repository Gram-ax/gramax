import { setQuote } from "@ext/agent/components/store/ChatStore";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { type ReadSelection, SelectionAnchor, useSelectionSpot } from "@ui-kit/SelectionAnchor";
import { type RefObject, useCallback, useMemo } from "react";

const QUOTABLE_SELECTOR = "[data-agent-quotable]";

const getQuotableRoot = (node: Node | null): HTMLElement | null => {
	const element = node?.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node?.parentElement;
	return element?.closest<HTMLElement>(QUOTABLE_SELECTOR) ?? null;
};

export interface SelectionQuoteTooltipProps {
	containerRef: RefObject<HTMLElement>;
}

export const SelectionQuoteTooltip = ({ containerRef }: SelectionQuoteTooltipProps) => {
	const readQuotable = useMemo<ReadSelection<string>>(
		() => (range) => {
			const quotableRoot = getQuotableRoot(range.commonAncestorContainer);
			if (!quotableRoot || !containerRef.current?.contains(quotableRoot)) return null;
			return range.toString().trim() || null;
		},
		[containerRef],
	);
	const { spot } = useSelectionSpot(readQuotable);
	const text = spot?.value;

	const onAskAgent = useCallback(() => {
		if (!text) return;
		setQuote({ text });
		window.getSelection()?.removeAllRanges();
	}, [text]);

	if (!spot) return null;

	return (
		<SelectionAnchor spot={spot}>
			<Button
				className="whitespace-nowrap pl-3 font-normal"
				iconClassName="-scale-x-100"
				onClick={onAskAgent}
				onMouseDown={(e) => e.preventDefault()}
				size="md"
				startIcon="message-circle-2"
				variant="outline"
			>
				{t("agent.ask-agent")}
			</Button>
		</SelectionAnchor>
	);
};
