import { Alert, AlertButton, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import type { ComponentProps, ReactNode } from "react";

export interface InlineErrorAction {
	text: string;
	onClick: () => void;
}

export interface InlineErrorProps {
	title: ReactNode;
	children?: ReactNode;
	icon?: string;
	status?: ComponentProps<typeof Alert>["status"];
	action?: InlineErrorAction;
	/**
	 * A slot because ui-kit may not import the errors extension. Rendered raw, so it must set
	 * `className="col-start-2"` itself; a wrapper would leave an empty grid row when it renders nothing.
	 */
	details?: ReactNode;
	className?: string;
}

/** An in-place error block; `ErrorDialog` is the modal counterpart. */
export const InlineError = ({
	action,
	children,
	className,
	details,
	icon = "circle-alert",
	status = "error",
	title,
}: InlineErrorProps) => (
	<Alert className={className} focus="high" status={status}>
		<AlertIcon icon={icon} />
		<AlertTitle>{title}</AlertTitle>
		{children && <AlertDescription>{children}</AlertDescription>}
		{details}
		{action && <AlertButton onClick={action.onClick}>{action.text}</AlertButton>}
	</Alert>
);

export default InlineError;
