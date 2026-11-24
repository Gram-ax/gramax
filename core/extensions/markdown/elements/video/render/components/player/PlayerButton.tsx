import { cn } from "@core-ui/utils/cn";
import { useVideoPlayer } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";
import { GlassToolbarButton, type GlassToolbarButtonProps } from "@ui-kit/GlassToolbar";
import { forwardRef } from "react";

export interface PlayerButtonProps extends Omit<GlassToolbarButtonProps, "tooltipText" | "aria-label"> {
	label: string;
}

const PlayerButton = forwardRef<HTMLButtonElement, PlayerButtonProps>(({ label, className, ...props }, ref) => {
	const { portal } = useVideoPlayer();

	return (
		<GlassToolbarButton
			className={cn(
				"relative shrink-0 p-1.5",
				"[@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:hover:bg-transparent",
				"[@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:inset-x-0 [@media(pointer:coarse)]:after:-inset-y-2 [@media(pointer:coarse)]:after:content-['']",
				className,
			)}
			ref={ref}
			tooltipPortalContainer={portal}
			tooltipSide="top"
			tooltipSideOffset={10}
			tooltipText={label}
			{...props}
		/>
	);
});

export default PlayerButton;
