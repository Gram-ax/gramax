import RichText from "@components/Atoms/RichText/RichText";
import { cn } from "@core-ui/utils/cn";
import { PlayAnimatedIcon } from "@ui-kit/AnimatedIcon";
import { Icon } from "@ui-kit/Icon";
import { toast as toastIcs } from "ics-ui-kit/components/toast";

export type ToastOptions = Parameters<typeof toastIcs>[1] & {
	icon?: string;
	/** Colours the icon alone, where `status` would paint the whole toast. */
	iconClassName?: string;
};

export const toast = (message: string, options: ToastOptions = {}) => {
	const { icon, iconClassName, ...otherOptions } = options;
	return toastIcs(<RichText text={message} />, {
		...otherOptions,
		icon: icon ? (
			<PlayAnimatedIcon delay={150} play>
				<Icon className={cn("align-top", iconClassName)} icon={icon} />
			</PlayAnimatedIcon>
		) : undefined,
	});
};
