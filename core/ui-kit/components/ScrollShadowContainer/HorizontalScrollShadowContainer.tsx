import { cn } from "@core-ui/utils/cn";
import { type ReactNode, useCallback, useRef } from "react";
import { useHorizontalScrollShadow } from "./useHorizontalScrollShadow";

type HorizontalScrollShadowContainerProps = {
	className?: string;
	contentClassName?: string;
	children: ReactNode;
};

export const HorizontalScrollShadowContainer = ({
	className,
	contentClassName,
	children,
}: HorizontalScrollShadowContainerProps) => {
	const scrollRef = useRef<HTMLDivElement>(null);
	const getScroll = useCallback(() => scrollRef.current, []);
	useHorizontalScrollShadow(getScroll);

	return (
		<div className={cn("-m-1 shrink-0 overflow-x-auto p-1 [scrollbar-width:none]", className)} ref={scrollRef}>
			<div className={cn("flex w-max min-w-full", contentClassName)}>{children}</div>
		</div>
	);
};
