import { cn } from "@core-ui/utils/cn";
import { Icon, type IconProps } from "@ui-kit/Icon";

export const ErrorIcon = ({ className, ...props }: IconProps) => (
	<Icon
		className={cn("align-[unset]! [display:unset]! fill-status-error [&_line]:text-white", className)}
		{...props}
	/>
);

export const SuccessIcon = ({ className, ...props }: IconProps) => (
	<Icon
		className={cn("align-[unset]! [display:unset]! fill-status-success [&_path]:text-white", className)}
		{...props}
	/>
);
