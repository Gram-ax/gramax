import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { type ButtonHTMLAttributes, forwardRef } from "react";

/** The cross in the corner of a window: settings or a full-screen sheet. */
export const WindowCloseButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
	(props, ref) => (
		<button
			aria-label={t("close")}
			className="absolute right-1.5 top-1.5 z-50 flex p-2 text-muted"
			ref={ref}
			type="button"
			{...props}
		>
			<Icon className="h-4 w-4" icon="x" size="lg" />
		</button>
	),
);

WindowCloseButton.displayName = "WindowCloseButton";
