import {
	type GlassPanelProps,
	GlassPanel as UiKitGlassPanel,
	glassPanelStyles as uiKitGlassPanelStyles,
} from "ics-ui-kit/components/glass-panel";
import { forwardRef } from "react";
import { tv } from "tailwind-variants";

export type { GlassPanelProps };

export const glassPanelStyles = tv({
	extend: uiKitGlassPanelStyles,
	variants: {
		material: {
			panel: "bg-alpha-20 [--glass-regular:var(--glass-thin)]",
		},
	},
});

const glassPanelMaterialStyles = tv({
	variants: {
		material: {
			panel: "bg-alpha-20 [--glass-regular:var(--glass-thin)]",
			window: "",
		},
	},
	defaultVariants: {
		material: "panel",
	},
});

export const GlassPanel = forwardRef<HTMLDivElement, GlassPanelProps>(({ className, material, ...props }, ref) => (
	<UiKitGlassPanel
		className={glassPanelMaterialStyles({ material, className })}
		material={material}
		ref={ref}
		{...props}
	/>
));
