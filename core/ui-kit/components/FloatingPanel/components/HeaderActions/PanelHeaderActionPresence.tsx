import { cn } from "@core-ui/utils/cn";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

const HIDDEN = { opacity: 0 };
const SHOWN = { opacity: 1 };

interface PanelHeaderActionPresenceProps {
	visible: boolean;
	hiddenCount: number;
	className?: string;
	children: ReactNode;
}

export const PanelHeaderActionPresence = ({
	visible,
	hiddenCount,
	className,
	children,
}: PanelHeaderActionPresenceProps) => (
	// the actions row is right-aligned and shrinks from the left: a leaving action must stay pinned by its right edge
	<AnimatePresence anchorX="right" initial={false} mode="popLayout">
		{visible && (
			<motion.div
				animate={SHOWN}
				className={cn("flex shrink-0 items-center", className)}
				exit={HIDDEN}
				initial={HIDDEN}
				key="action"
				layout="position"
				// Without it every header re-render reads the document scroll: a full style recalc in Safari.
				layoutDependency={hiddenCount}
			>
				{children}
			</motion.div>
		)}
	</AnimatePresence>
);
