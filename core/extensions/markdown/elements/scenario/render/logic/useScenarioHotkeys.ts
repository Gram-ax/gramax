import { type RefObject, useEffect } from "react";

let activeRoot: HTMLElement | null = null;

const isTyping = (target: EventTarget | null) => {
	if (!(target instanceof HTMLElement)) return false;
	return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
};

/**
 * Digits pick a choice and Backspace goes back in the scenario the reader touched last; with two scenarios on a page
 * the other one stays where it was. Until the reader touches a scenario, the keys stay with the page.
 */
const useScenarioHotkeys = (
	rootRef: RefObject<HTMLElement>,
	enabled: boolean,
	onDigit: (choiceIndex: number) => void,
	onBack: () => void,
) => {
	useEffect(() => {
		const root = rootRef.current;
		if (!enabled || !root) return;
		// A scenario inside a step hears the press too: the innermost one around it takes the keys.
		const activate = (event: Event) => {
			if (event.target instanceof Element && event.target.closest("[data-component='scenario']") === root)
				activeRoot = root;
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (activeRoot !== root || event.defaultPrevented) return;
			if (event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
			if (/^[1-9]$/.test(event.key)) {
				event.preventDefault();
				onDigit(Number(event.key) - 1);
			} else if (event.key === "Backspace") {
				event.preventDefault();
				onBack();
			}
		};
		root.addEventListener("pointerdown", activate);
		root.addEventListener("focusin", activate);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			root.removeEventListener("pointerdown", activate);
			root.removeEventListener("focusin", activate);
			document.removeEventListener("keydown", onKeyDown);
			if (activeRoot === root) activeRoot = null;
		};
	}, [rootRef, enabled, onDigit, onBack]);
};

export default useScenarioHotkeys;
