import LucideIconComponent, { type IconCode } from "@components/Atoms/Icon/LucideIcon";
import type { AnimatedIconComponent } from "lucide-animated-icons/core";
import { createLazyAnimatedIcon } from "lucide-animated-icons/core";
import { useContext } from "react";
import { animatedIconLoaders } from "./animatedIconLoaders";
import { StaticIconCodesContext } from "./StaticIcons";

const lazyIcons = new Map<string, AnimatedIconComponent>();

export const resolveButtonIcon = (code: IconCode | string) => {
	const staticIcon = LucideIconComponent(code) as AnimatedIconComponent | null;
	const load = animatedIconLoaders[code];
	if (!load || !staticIcon) return staticIcon;
	let lazy = lazyIcons.get(code);
	if (!lazy) {
		lazy = createLazyAnimatedIcon(code, load, staticIcon);
		lazyIcons.set(code, lazy);
	}
	return lazy;
};

export const useResolvedButtonIcon = (code?: IconCode | string) => {
	const staticCodes = useContext(StaticIconCodesContext);
	if (!code || typeof code !== "string") return null;
	if (staticCodes.has(code)) return LucideIconComponent(code) as AnimatedIconComponent | null;
	return resolveButtonIcon(code);
};
