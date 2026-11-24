import { cn } from "@core-ui/utils/cn";
import type { ReactNode } from "react";

export const OrganizationSettingsTabWrapper = ({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) => {
	return <div className={cn("p-6", className)}>{children}</div>;
};
