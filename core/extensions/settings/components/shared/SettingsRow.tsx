import { cn } from "@core-ui/utils/cn";
import type { ReactNode } from "react";

export type SettingsRowLayout = "inline" | "stacked";

export type SettingsRowContentProps = {
	/** Picked by control type, not text length: `inline` for switches, selects, pickers, single-line inputs and one
	 * action button; `stacked` for textareas, tag lists, uploads, tables and previews. */
	layout?: SettingsRowLayout;
	/** `field` gives an inline select or picker a steady width; switches and buttons keep their own. */
	controlWidth?: "auto" | "field";
	label?: ReactNode;
	description?: ReactNode;
	control: ReactNode;
};

export type SettingsRowProps = SettingsRowContentProps & {
	settingId: string;
	message?: ReactNode;
};

export const settingsDescriptionClassName = "font-sans text-xs font-normal tracking-tight text-muted";

export const settingsLabelClassName = "font-sans text-sm font-normal leading-4 text-primary-fg";

// A half-pixel line under the row, as the kit draws the separators of its glass menus: Chrome rounds a border
// thinner than 1px up to 1px, a box of that height it keeps.
export const settingsRowClassName =
	"relative flex flex-col gap-1.5 py-3 after:absolute after:inset-x-0 after:bottom-0 after:h-[0.5px] after:bg-secondary-border last:after:hidden";

export const SettingsRowContent = ({
	layout = "stacked",
	controlWidth = "auto",
	label,
	description,
	control,
}: SettingsRowContentProps) => {
	const hasText = !!label || !!description;
	const isInline = layout === "inline";

	return (
		<div
			className={cn(
				"flex min-w-0",
				!isInline && "flex-col gap-3",
				isInline &&
					controlWidth === "field" &&
					"flex-col gap-3 settings-wide:flex-row settings-wide:items-center settings-wide:gap-6",
				isInline && controlWidth !== "field" && "items-center gap-6",
			)}
		>
			{hasText && (
				<div className="flex min-w-0 flex-1 flex-col gap-1">
					{label}
					{description && <div className={settingsDescriptionClassName}>{description}</div>}
				</div>
			)}
			<div
				className={cn(
					"min-w-0",
					isInline ? "flex min-h-10 shrink-0 items-center justify-end lg:min-h-9" : "w-full",
					isInline && controlWidth === "field" && "w-full settings-wide:w-80",
				)}
			>
				{control}
			</div>
		</div>
	);
};

export const SettingsRow = ({ settingId, message, ...content }: SettingsRowProps) => (
	<div className={settingsRowClassName} data-setting-id={settingId}>
		<SettingsRowContent {...content} />
		{message}
	</div>
);
