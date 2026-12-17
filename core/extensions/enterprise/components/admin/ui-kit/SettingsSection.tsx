import { cn } from "@core-ui/utils/cn";
import { Description } from "@ui-kit/Description";
import type { ReactNode } from "react";

export const sectionTitleClass = "text-sm font-semibold";

interface SettingsSectionProps {
	title?: ReactNode;
	count?: ReactNode;
	description?: ReactNode;
	actions?: ReactNode;
	children?: ReactNode;
	className?: string;
	contentClassName?: string;
	titleClassName?: string;
	headerClassName?: string;
	/** Lets settings search find this section and scroll to it. */
	settingId?: string;
}

export const SettingsSection = ({
	title,
	count,
	description,
	actions,
	children,
	className,
	contentClassName,
	titleClassName,
	headerClassName,
	settingId,
}: SettingsSectionProps) => {
	const hasHeader = title !== undefined || count !== undefined || actions !== undefined;

	return (
		<div className={cn("space-y-4", className)} data-setting-id={settingId}>
			{(hasHeader || description) && (
				<div className={cn("space-y-1", headerClassName)}>
					{hasHeader && (
						<div className={"flex items-center justify-between gap-4"}>
							<div className="flex items-baseline gap-2">
								{title !== undefined && (
									<h2 className={cn(sectionTitleClass, titleClassName)}>{title}</h2>
								)}
								{count !== undefined && count}
							</div>
							{actions}
						</div>
					)}
					{description && <Description>{description}</Description>}
				</div>
			)}
			{children && <div className={contentClassName}>{children}</div>}
		</div>
	);
};
