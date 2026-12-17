import { GlassToolbarButton, type GlassToolbarButtonProps, GlassToolbarIcon } from "@ui-kit/GlassToolbar";
import { forwardRef } from "react";

export const SearchButton = forwardRef<HTMLButtonElement, Omit<GlassToolbarButtonProps, "children">>((props, ref) => (
	<GlassToolbarButton focusable ref={ref} {...props}>
		<GlassToolbarIcon icon="search" />
	</GlassToolbarButton>
));
