import { useEffect } from "react";
import { watchTextOverflow } from "../lib/watchTextOverflow";

/** Runs every cut-off fade on to its edge, and lets overflowing text fade in browsers without scroll timelines. */
export const useTextOverflowWatch = () => {
	useEffect(() => watchTextOverflow(document.body), []);
};
