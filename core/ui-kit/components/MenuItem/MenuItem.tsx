import { AnimatedIconTriggerContext, useAnimatedIconTrigger } from "@ui-kit/AnimatedIcon";
import { narrowVariant, useComponentVariant } from "@ui-kit/hooks/useComponentVariant";
import { MENU_ITEM_ANATOMY, MenuItem as UiKitMenuItem } from "ics-ui-kit/components/menu-item";
import { forwardRef } from "react";
import { tv } from "tailwind-variants";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

export interface MenuItemProps extends ExtractComponentGeneric<typeof UiKitMenuItem> {
	animateIcons?: boolean;
}

const glassMenuItemStyles = tv({
	base: [
		...MENU_ITEM_ANATOMY,
		"rounded-lg bg-transparent text-primary-fg",
		"hover:bg-secondary-border focus:bg-secondary-border",
	],
	variants: {
		disabled: {
			true: "pointer-events-none opacity-50",
		},
	},
});

const PlainMenuItem = forwardRef<HTMLDivElement, Omit<MenuItemProps, "animateIcons">>(
	({ className, disabled, ...props }, ref) => {
		const { variant } = useComponentVariant();

		if (!narrowVariant(variant, ["glass"]))
			return <UiKitMenuItem className={className} disabled={disabled} ref={ref} {...props} />;

		return <div className={glassMenuItemStyles({ className, disabled })} ref={ref} {...props} />;
	},
);

const AnimatedMenuItem = forwardRef<HTMLDivElement, Omit<MenuItemProps, "animateIcons">>(
	({ onPointerEnter, onPointerLeave, onFocus, onBlur, ...props }, ref) => {
		const { hub, handlers } = useAnimatedIconTrigger<HTMLDivElement>({
			onPointerEnter,
			onPointerLeave,
			onFocus,
			onBlur,
		});

		return (
			<AnimatedIconTriggerContext.Provider value={hub}>
				<PlainMenuItem {...props} {...handlers} ref={ref} />
			</AnimatedIconTriggerContext.Provider>
		);
	},
);

export const MenuItem = forwardRef<HTMLDivElement, MenuItemProps>(({ animateIcons, ...props }, ref) =>
	animateIcons ? <AnimatedMenuItem {...props} ref={ref} /> : <PlainMenuItem {...props} ref={ref} />,
);

MenuItem.displayName = "MenuItem";
