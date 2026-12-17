import type { TextQuote } from "@components/Article/SearchHandler/logic/selectionAnchor";
import t from "@ext/localization/locale/translate";
import { Quote } from "@ui-kit/Quote";

interface AnchorQuoteProps {
	quote: TextQuote;
	onCancel?: () => void;
	onOpen?: () => void;
}

export const AnchorQuote = ({ quote, onCancel, onOpen }: AnchorQuoteProps) => (
	<Quote data-testid="anchor-quote" onOpen={onOpen} onRemove={onCancel} removeLabel={t("cancel")}>
		{quote.text}
	</Quote>
);
