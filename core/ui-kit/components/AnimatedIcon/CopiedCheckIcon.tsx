import { cn } from "@core-ui/utils/cn";
import type { AnimatedIconProps } from "lucide-animated-icons/core";
import { motion, useReducedMotion } from "motion/react";
import { forwardRef } from "react";

export const CopiedCheckIcon = forwardRef<SVGSVGElement, AnimatedIconProps>(
	({ className, height = 24, strokeWidth = 2, style, viewBox = "0 0 24 24", width = 24 }, ref) => {
		const reducedMotion = useReducedMotion();
		return (
			<svg
				aria-hidden="true"
				className={cn("lucide lucide-check", className)}
				fill="none"
				height={height}
				ref={ref}
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={strokeWidth}
				style={style}
				viewBox={viewBox}
				width={width}
				xmlns="http://www.w3.org/2000/svg"
			>
				<motion.path
					animate={{ pathLength: 1 }}
					d="M20 6 9 17l-5-5"
					initial={reducedMotion ? false : { pathLength: 0 }}
					transition={{ duration: 0.3, ease: "easeOut" }}
				/>
			</svg>
		);
	},
);
CopiedCheckIcon.displayName = "CopiedCheckIcon";
