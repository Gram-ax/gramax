import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import { cn } from "@core-ui/utils/cn";
import { GlassToolbarIcon } from "@ui-kit/GlassToolbar";

interface PlayerIconProps {
	icon: IconCode;
	filled?: boolean;
	className?: string;
}

const PlayerIcon = ({ icon, filled = false, className }: PlayerIconProps) => (
	<GlassToolbarIcon
		className={cn("text-white", filled ? "fill-current stroke-[1.5]" : "stroke-[1.5]", className)}
		icon={icon}
	/>
);

export default PlayerIcon;
