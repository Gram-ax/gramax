import Icon from "@components/Atoms/Icon";
import RichText from "@components/Atoms/RichText/RichText";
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
		icon: icon ? <Icon className={iconClassName} code={icon} style={{ verticalAlign: "top" }} /> : undefined,
	});
};
