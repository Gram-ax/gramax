import type { AnimatedIconLoader } from "lucide-animated-icons/core";
import { animatedIconLoaders as lucideAnimatedIconLoaders } from "lucide-animated-icons/dynamic";
import { customAnimatedIconLoaders } from "./defs";

export const animatedIconLoaders: Record<string, AnimatedIconLoader> = {
	...lucideAnimatedIconLoaders,
	...customAnimatedIconLoaders,
};
