import type { ScrollGuardStore } from "@ext/agent/components/hooks/scrollGuardStore";
import type { ChatScroller } from "@ext/agent/components/hooks/useChatScroller";
import { type RefObject, useLayoutEffect, useRef } from "react";

type LastTurn = {
	sessionId: string | null;
	userMessageId: string;
};

export const useStickToBottom = (
	scroller: ChatScroller,
	innerContentRef: RefObject<HTMLDivElement>,
	scrollGuardStore: ScrollGuardStore,
	sessionId: string | null,
	lastUserMessageId: string | null,
) => {
	const lastTurnRef = useRef<LastTurn | null>(null);

	useLayoutEffect(() => {
		if (!lastUserMessageId) {
			lastTurnRef.current = null;
			return;
		}

		const prev = lastTurnRef.current;
		lastTurnRef.current = { sessionId, userMessageId: lastUserMessageId };
		if (prev?.sessionId === sessionId && prev.userMessageId !== lastUserMessageId) scroller.scrollToEnd("smooth");

		const inner = innerContentRef.current;
		if (!inner) return;

		let alive = true;
		let rafId: number | null = null;
		const root = scroller.rootRef.current;
		let lastScrollHeight: number | null = root?.isConnected ? root.scrollHeight : null;
		const shouldFollow = () => alive && !scroller.isUserScrolledUp.current && !scrollGuardStore.hasOpenGuard();

		const syncBaseline = () => {
			const el = scroller.rootRef.current;
			lastScrollHeight = el?.isConnected ? el.scrollHeight : null;
		};

		const ro = root && typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncBaseline) : null;
		if (root) ro?.observe(root);

		const mo = new MutationObserver(() => {
			if (rafId !== null) return;
			rafId = requestAnimationFrame(() => {
				rafId = null;
				const el = scroller.rootRef.current;
				if (!el?.isConnected) {
					lastScrollHeight = null;
					return;
				}
				const nextScrollHeight = el.scrollHeight;
				const grew = lastScrollHeight !== null && nextScrollHeight > lastScrollHeight;
				lastScrollHeight = nextScrollHeight;
				if (grew && shouldFollow()) scroller.scrollToEnd("instant");
			});
		});
		mo.observe(inner, { childList: true, subtree: true, characterData: true });

		return () => {
			alive = false;
			if (rafId !== null) cancelAnimationFrame(rafId);
			ro?.disconnect();
			mo.disconnect();
		};
	}, [sessionId, lastUserMessageId, scroller, innerContentRef, scrollGuardStore]);
};
