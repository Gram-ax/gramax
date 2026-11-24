import { cn } from "@core-ui/utils/cn";
import { AnimatePresence, MotionConfig, motion, type Transition } from "motion/react";
import { toOdometerChars } from "./toOdometerChars";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
const ROLL: Transition = { type: "spring", duration: 0.5, bounce: 0 };

export interface AnimatedNumberProps {
	/** The number already formatted for display; every digit in it rolls to its new value. */
	value: string;
	className?: string;
}

export const AnimatedNumber = ({ value, className }: AnimatedNumberProps) => (
	<MotionConfig reducedMotion="user" transition={ROLL}>
		<span className={cn("relative inline-flex whitespace-pre tabular-nums", className)}>
			<span className="sr-only">{value}</span>
			<AnimatePresence initial={false} mode="popLayout">
				{toOdometerChars(value).map(({ key, char, digit }) => (
					<motion.span
						animate={{ opacity: 1 }}
						aria-hidden
						className="inline-block"
						exit={{ opacity: 0 }}
						initial={{ opacity: 0 }}
						key={key}
						layout="position"
					>
						{digit === null ? char : <DigitReel digit={digit} />}
					</motion.span>
				))}
			</AnimatePresence>
		</span>
	</MotionConfig>
);

// clip-path instead of overflow: an inline-block with hidden overflow drops its text baseline.
const DigitReel = ({ digit }: { digit: number }) => (
	<span className="relative inline-block [clip-path:inset(0)]">
		<span className="invisible">0</span>
		<motion.span
			animate={{ y: `${-digit * 10}%` }}
			className="absolute inset-x-0 top-0 flex flex-col items-center"
			initial={false}
		>
			{DIGITS.map((reelDigit) => (
				<span key={reelDigit}>{reelDigit}</span>
			))}
		</motion.span>
	</span>
);
