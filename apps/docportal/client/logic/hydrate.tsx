import lucideIcons from "@dynamicImports/lucide-icons";
import type { ReactNode } from "react";
import { hydrateRoot } from "react-dom/client";
import { applyInitialUiLanguage } from "./applyInitialUiLanguage";

export const hydrate = (container: HTMLElement, page: ReactNode) => {
	const run = () => {
		applyInitialUiLanguage(window.initialData.uiLanguage);
		hydrateRoot(container, page);
	};
	// The server renders the icons from a lucide module it already holds; before it loads here they render empty.
	void lucideIcons().then(run, run);
};
