import { AnimatedIconTriggerContext } from "lucide-animated-icons/core";
import { createContext, type ReactNode } from "react";

const EMPTY_CODES: ReadonlySet<string> = new Set();
const SELECTION_CHECK_CODES: ReadonlySet<string> = new Set(["check"]);

export const StaticIconCodesContext = createContext<ReadonlySet<string>>(EMPTY_CODES);

export const StaticIcons = ({ children }: { children: ReactNode }) => (
	<AnimatedIconTriggerContext.Provider value={null}>{children}</AnimatedIconTriggerContext.Provider>
);

export const StaticSelectionCheck = ({ children }: { children: ReactNode }) => (
	<StaticIconCodesContext.Provider value={SELECTION_CHECK_CODES}>{children}</StaticIconCodesContext.Provider>
);
