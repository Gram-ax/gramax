import { cn } from "@core-ui/utils/cn";
import { motion, type Transition } from "motion/react";
import type { ReactNode } from "react";

const STATE_CLASS_NAME =
	"pointer-events-auto absolute inset-0 flex items-center justify-center px-2 data-[visible=false]:pointer-events-none";
const STATE_SHOWN = { opacity: 1 };
const STATE_HIDDEN = { opacity: 0 };
const STATE_TRANSITION: Transition = { duration: 0.18, ease: [0.22, 1, 0.36, 1] };

/** One state of the button text; the states are stacked and cross-fade into each other. */
export const ProgressButtonState = ({
	visible,
	className,
	children,
}: {
	visible: boolean;
	className?: string;
	children: ReactNode;
}) => (
	<motion.div
		animate={visible ? STATE_SHOWN : STATE_HIDDEN}
		aria-hidden={!visible}
		className={cn(STATE_CLASS_NAME, className)}
		data-visible={visible}
		initial={false}
		transition={STATE_TRANSITION}
	>
		{children}
	</motion.div>
);
