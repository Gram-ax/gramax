import { Icon } from "@ui-kit/Icon";
import { forwardRef } from "react";

interface PlayButtonProps {
	className?: string;
	onClick?: () => void;
}

const PlayButton = forwardRef<HTMLSpanElement, PlayButtonProps>(({ className, onClick }, ref) => {
	return (
		<div className={className} onClick={onClick}>
			<span
				className="[&_svg]:absolute [&_svg]:inset-0 [&_svg]:m-auto [&_svg]:z-[var(--z-index-foreground)] [&_svg]:h-[min(5em,70%)] [&_svg]:w-auto [&_svg]:cursor-pointer [&_svg]:text-[color:var(--color-white)] [&_svg]:[filter:drop-shadow(0px_0px_2px_rgba(0,0,0,0.7))]"
				ref={ref}
			>
				<Icon icon="play-button" />
			</span>
		</div>
	);
});

export default PlayButton;
