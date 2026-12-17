import Tooltip from "@components/Atoms/Tooltip";
import { cn } from "@core-ui/utils/cn";
// biome-ignore lint/style/noRestrictedImports: pre-existing @emotion/styled import; the Tailwind migration is not this change's scope
import styled from "@emotion/styled";
import { type HTMLAttributes, useEffect, useRef, useState } from "react";

const TruncatedDiv = styled.div<{ maxWidth: number }>`
	display: block;
	max-width: ${({ maxWidth }) => maxWidth}px;
`;

export type TruncatedDivProps = HTMLAttributes<HTMLDivElement> & {
	maxWidth?: number;
};

const TruncatedText = ({ children, className, maxWidth = 180, ...props }: TruncatedDivProps) => {
	const ref = useRef<HTMLDivElement>(null);
	const [isOverflowing, setIsOverflowing] = useState(false);

	// biome-ignore lint/correctness/useExhaustiveDependencies: re-measures when the text changes
	useEffect(() => setIsOverflowing(ref.current.clientWidth >= maxWidth - 1), [children, maxWidth]);

	return (
		<Tooltip content={isOverflowing ? children : null} hideInMobile hideOnClick placement="left">
			<TruncatedDiv {...props} className={cn("truncate", className)} maxWidth={maxWidth} ref={ref}>
				{children}
			</TruncatedDiv>
		</Tooltip>
	);
};

export default TruncatedText;
