import { cn } from "@core-ui/utils/cn";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

const EXIT_MS = 150;

interface Slide {
	key: string;
	node: ReactNode;
}

interface QuizFooterTransitionProps {
	stateKey: string;
	children: ReactNode;
}

const useLeavingSlide = (stateKey: string, children: ReactNode) => {
	const [shown, setShown] = useState<Slide>({ key: stateKey, node: children });
	const [leaving, setLeaving] = useState<Slide | null>(null);

	if (shown.key !== stateKey) {
		setLeaving(shown);
		setShown({ key: stateKey, node: children });
	}

	useLayoutEffect(() => {
		if (!leaving) return;
		const timer = setTimeout(() => setLeaving(null), EXIT_MS);
		return () => clearTimeout(timer);
	}, [leaving]);

	return leaving;
};

const useAnimatedHeight = () => {
	const ref = useRef<HTMLDivElement>(null);
	const [height, setHeight] = useState<number>();

	useLayoutEffect(() => {
		const node = ref.current;
		if (!node) return;
		const observer = new ResizeObserver(([entry]) => {
			const next = Math.ceil(entry.borderBoxSize?.[0]?.blockSize ?? node.offsetHeight);
			setHeight((previous) => (previous === next ? previous : next));
		});
		observer.observe(node);
		return () => observer.disconnect();
	}, []);

	return { ref, height };
};

export const QuizFooterTransition = ({ stateKey, children }: QuizFooterTransitionProps) => {
	const leaving = useLeavingSlide(stateKey, children);
	const { ref, height } = useAnimatedHeight();

	return (
		<div
			className="overflow-hidden transition-[height] duration-200 ease-out motion-reduce:transition-none"
			style={{ height }}
		>
			<div className="grid" ref={ref}>
				{leaving && (
					<div
						aria-hidden
						className="pointer-events-none [grid-area:1/1] animate-out fade-out-0 fill-mode-forwards duration-150 ease-in motion-reduce:hidden"
						key={leaving.key}
					>
						{leaving.node}
					</div>
				)}
				<div
					className={cn(
						"[grid-area:1/1]",
						leaving &&
							"animate-in fade-in-0 slide-in-from-bottom-1 duration-200 ease-out motion-reduce:animate-none",
					)}
					key={stateKey}
				>
					{children}
				</div>
			</div>
		</div>
	);
};
