import { scrollToElement } from "@components/Article/SearchHandler/logic/ArticleSearchFragmentHander";
import type { TextQuote } from "@components/Article/SearchHandler/logic/selectionAnchor";
import type { NewComment } from "@ext/enterprise/feedback/types";
import type { JSONContent } from "@tiptap/core";
import { useCallback, useEffect, useRef, useState } from "react";

export const useQuotedComment = (add: (comment: NewComment) => Promise<boolean>) => {
	const [quote, setQuote] = useState<TextQuote | null>(null);
	const composer = useRef<HTMLDivElement>(null);

	const startQuote = useCallback((selected: TextQuote) => {
		window.getSelection()?.removeAllRanges();
		setQuote(selected);
	}, []);
	const dropQuote = useCallback(() => setQuote(null), []);

	useEffect(() => {
		if (!quote || !composer.current) return;
		const field = composer.current;
		scrollToElement(field);
		requestAnimationFrame(() => field.querySelector<HTMLElement>('[data-testid="comment-editor"]')?.focus());
	}, [quote]);

	const onSubmit = useCallback(
		async (content: JSONContent[]) => {
			const saved = await add({ content, quote: quote ?? undefined });
			if (saved) setQuote(null);
			return saved;
		},
		[add, quote],
	);

	return { quote, composer, startQuote, dropQuote, onSubmit };
};
