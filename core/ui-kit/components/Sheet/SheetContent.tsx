import { SheetContent as UiKitSheetContent } from "ics-ui-kit/components/sheet";
import { type ComponentProps, forwardRef } from "react";

type SheetContentProps = Omit<ComponentProps<typeof UiKitSheetContent>, "overlayType" | "overlayBlur">;

export const SheetContent = forwardRef<HTMLDivElement, SheetContentProps>((props, ref) => (
	<UiKitSheetContent {...props} overlayBlur={false} overlayType="dimmed" ref={ref} />
));
