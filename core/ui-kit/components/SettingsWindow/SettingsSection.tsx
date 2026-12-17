import { cn } from "@core-ui/utils/cn";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { forwardRef, type ReactNode } from "react";
import { SectionHeader, type SectionHeaderProps } from "./SectionHeader";

/** The label column of a horizontal field, the same in every settings window. */
export const SETTINGS_LABEL_CLASS = "w-36 shrink-0";

/** The scrolling part of a tab: what does not fit fades out at the edge instead of being cut by the bar. */
export const SettingsScrollArea = forwardRef<HTMLDivElement, { children: ReactNode }>(({ children }, ref) => (
	// The kit wraps the children in a div of its own: it has to stretch too, or nothing inside can fill the height.
	<ScrollShadowContainer
		className="settings-content flex min-h-0 flex-1 flex-col px-5 pb-4 pt-3 [&>div]:flex [&>div]:flex-1 [&>div]:flex-col"
		ref={ref}
	>
		<div className="flex flex-1 flex-col gap-6">{children}</div>
	</ScrollShadowContainer>
));

export interface SettingsSectionProps extends SectionHeaderProps {
	children: ReactNode;
	stackClassName?: string;
}

/** One tab of a settings window: its name and a line about it, then the fields, scrolling between the two bars. */
export const SettingsSection = ({ title, description, children, stackClassName }: SettingsSectionProps) => (
	<SettingsScrollArea>
		<SectionHeader description={description} title={title} />
		<div className={cn("flex flex-col", stackClassName)}>{children}</div>
	</SettingsScrollArea>
);
