import { flashFoundElement } from "@core-ui/utils/flashFoundElement";
import { getCenteredScrollTop } from "@core-ui/utils/getCenteredScrollTop";
import { useCallback, useEffect, useRef, useState } from "react";

const WAIT_FOR_ROW_MS = 5000;

const findRow = (root: HTMLElement, id: string) =>
	root.querySelector<HTMLElement>(`[data-setting-id="${CSS.escape(id)}"]`);

const revealRow = (scrollContainer: HTMLElement | null, row: HTMLElement) => {
	const container = scrollContainer?.contains(row) ? scrollContainer : row.closest<HTMLElement>(".settings-content");
	if (container) container.scrollTo({ top: Math.max(0, getCenteredScrollTop(container, row)), behavior: "smooth" });
	row.querySelector<HTMLElement>("input, textarea, button")?.focus({ preventScroll: true });
	flashFoundElement(row);
};

/** `rootRef` bounds the lookup of `[data-setting-id]`; `scrollRef` is the container that scrolls to it. */
export const useRevealSetting = () => {
	const rootRef = useRef<HTMLDivElement>(null);
	const scrollRef = useRef<HTMLDivElement>(null);
	const [pendingId, setPendingId] = useState<string | null>(null);

	useEffect(() => {
		const root = rootRef.current;
		if (!pendingId || !root) return;

		const tryReveal = () => {
			const row = findRow(root, pendingId);
			if (!row) return false;
			setPendingId(null);
			revealRow(scrollRef.current, row);
			return true;
		};
		if (tryReveal()) return;

		// The target page may still be loading; wait for its row to mount.
		const observer = new MutationObserver(() => {
			if (tryReveal()) observer.disconnect();
		});
		observer.observe(root, { childList: true, subtree: true });
		const timer = setTimeout(() => {
			observer.disconnect();
			setPendingId(null);
		}, WAIT_FOR_ROW_MS);

		return () => {
			observer.disconnect();
			clearTimeout(timer);
		};
	}, [pendingId]);

	const reveal = useCallback((id: string) => setPendingId(id), []);

	return { rootRef, scrollRef, reveal };
};
