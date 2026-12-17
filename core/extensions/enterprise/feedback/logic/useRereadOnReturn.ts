import { useEffect, useRef } from "react";

/** Reads again when the reader comes back to the tab: comments may have been added on the portal meanwhile. */
export const useRereadOnReturn = (reread: () => unknown) => {
	const latest = useRef(reread);
	latest.current = reread;

	useEffect(() => {
		const onChange = () => {
			if (document.visibilityState === "visible") void latest.current();
		};
		document.addEventListener("visibilitychange", onChange);
		return () => document.removeEventListener("visibilitychange", onChange);
	}, []);
};
