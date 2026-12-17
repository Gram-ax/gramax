import { scrollToElement } from "@components/Article/SearchHandler/logic/ArticleSearchFragmentHander";
import { COMMENT_ID_PREFIX } from "@ext/enterprise/feedback/logic/commentElementId";
import { useEffect, useRef, useState } from "react";

const COMMENT_HASH = new RegExp(`^#(${COMMENT_ID_PREFIX}\\d+)$`);
// The router of the portal does not fire `hashchange` on a push: wouter dispatches these two on `history`.
const NAVIGATION_EVENTS = ["hashchange", "popstate", "pushState", "replaceState"];

export const useScrollToComment = (discussion: unknown, reload: () => unknown) => {
	const [hash, setHash] = useState("");
	const reloadedFor = useRef<string | null>(null);

	useEffect(() => {
		const read = () => setHash(window.location.hash);
		read();
		for (const event of NAVIGATION_EVENTS) window.addEventListener(event, read);
		return () => {
			for (const event of NAVIGATION_EVENTS) window.removeEventListener(event, read);
		};
	}, []);

	useEffect(() => {
		const id = COMMENT_HASH.exec(hash)?.[1];
		if (!discussion || !id) return;
		const frame = requestAnimationFrame(() => {
			const element = document.getElementById(id);
			if (element) return scrollToElement(element);
			if (reloadedFor.current === hash) return;
			reloadedFor.current = hash;
			reload();
		});
		return () => cancelAnimationFrame(frame);
	}, [discussion, hash, reload]);
};
